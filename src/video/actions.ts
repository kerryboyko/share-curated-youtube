'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getEditableCollectionForUpdate } from '@/collection/queries';
import { withDatabase } from '@/db';
import { collectionVideoInserts, videoInserts } from '@/db/inserts';
import { refreshVideoMetadata } from '@/youtube/metadata';
import { getNextVideoPosition, matchesCollectionVideo } from './queries';
import { collectionVideos } from '@/db/schema';
import { youtubeVideoIdSchema } from '@/utils/youtube';
import { addVideoSchema, editVideoSchema } from './validation';

const collectionIdSchema = z.uuid();

const ERRORS = {
  missing: 'Collection not found or you do not have permission to edit it.',
  videoMissing: 'Video not found in this collection.',
  duplicate: 'This video is already in your collection.',
  timestamp: 'The selected timestamps fall outside the video duration.',
  save: 'Could not add the video. Please try again.',
  update: 'Could not update the video. Please try again.',
  remove: 'Could not remove the video. Please try again.',
};
interface CollectionLocation {
  username: string;
  slug: string;
}

type VideoMutationResult = CollectionLocation | { error: string };

function isCheckViolation(error: unknown): boolean {
  const cause = error instanceof Error ? error.cause : null;

  return [error, cause].some(
    (value) =>
      value !== null && typeof value === 'object' && 'code' in value && value.code === '23514',
  );
}

function revalidatePathsAndRedirect(
  { username, slug }: CollectionLocation,
  youtubeId?: string,
): never {
  const collectionPath = `/${username}/c/${slug}`;

  revalidatePath(collectionPath);
  revalidatePath(`/${username}`);
  revalidatePath(`/${username}/collections`);
  if (youtubeId !== undefined) {
    revalidatePath(`${collectionPath}/v/${youtubeId}/edit`);
  }
  redirect(collectionPath);
}

export async function addVideoToCollection(collectionId: string, form: FormData): Promise<string> {
  if (!collectionIdSchema.safeParse(collectionId).success) {
    return ERRORS.missing;
  }

  const parsed = addVideoSchema.safeParse(Object.fromEntries(form));

  if (!parsed.success) {
    return parsed.error.issues[0].message;
  }

  const { youtubeId, commentary, startSeconds, endSeconds } = parsed.data;

  let result: VideoMutationResult;

  try {
    result = await withDatabase(async (tx) => {
      const collection = await getEditableCollectionForUpdate(tx, collectionId);

      if (collection === undefined) {
        return { error: ERRORS.missing };
      }

      await tx.insert(videoInserts).values({ youtubeId }).onConflictDoNothing();

      const position = await getNextVideoPosition(tx, collectionId);

      const inserted = await tx
        .insert(collectionVideoInserts)
        .values({
          collectionId,
          youtubeId,
          position,
          commentary: commentary === '' ? null : commentary,
          startSeconds,
          endSeconds,
        })
        .onConflictDoNothing({
          target: [collectionVideoInserts.collectionId, collectionVideoInserts.youtubeId],
        })
        .returning({ youtubeId: collectionVideoInserts.youtubeId });

      if (inserted.length === 0) {
        return { error: ERRORS.duplicate };
      }

      return collection;
    });
  } catch (error) {
    return isCheckViolation(error) ? ERRORS.timestamp : ERRORS.save;
  }

  if ('error' in result) {
    return result.error;
  }

  // The transaction has already committed. A metadata failure must
  // not encourage the curator to resubmit a successfully added video.
  await refreshVideoMetadata(youtubeId).catch(() => undefined);

  revalidatePathsAndRedirect(result);
}

export async function updateCollectionVideo(
  collectionId: string,
  youtubeId: string,
  form: FormData,
): Promise<string> {
  if (!collectionIdSchema.safeParse(collectionId).success) {
    return ERRORS.missing;
  }

  if (!youtubeVideoIdSchema.safeParse(youtubeId).success) {
    return ERRORS.videoMissing;
  }

  const parsed = editVideoSchema.safeParse(Object.fromEntries(form));

  if (!parsed.success) {
    return parsed.error.issues[0].message;
  }

  const { commentary, startSeconds, endSeconds } = parsed.data;

  let result: VideoMutationResult;

  try {
    result = await withDatabase(async (tx) => {
      const collection = await getEditableCollectionForUpdate(tx, collectionId);

      if (collection === undefined) {
        return { error: ERRORS.missing };
      }

      const updated = await tx
        .update(collectionVideos)
        .set({
          commentary: commentary === '' ? null : commentary,
          startSeconds,
          endSeconds,
        })
        .where(matchesCollectionVideo(collectionId, youtubeId))
        .returning({ youtubeId: collectionVideos.youtubeId });

      if (updated.length === 0) {
        return { error: ERRORS.videoMissing };
      }

      return collection;
    });
  } catch (error) {
    return isCheckViolation(error) ? ERRORS.timestamp : ERRORS.update;
  }

  if ('error' in result) {
    return result.error;
  }

  revalidatePathsAndRedirect(result, youtubeId);
}

export async function removeVideoFromCollection(
  collectionId: string,
  youtubeId: string,
): Promise<string> {
  if (!collectionIdSchema.safeParse(collectionId).success) {
    return ERRORS.missing;
  }

  if (!youtubeVideoIdSchema.safeParse(youtubeId).success) {
    return ERRORS.videoMissing;
  }

  let result: VideoMutationResult;

  try {
    result = await withDatabase(async (tx) => {
      const collection = await getEditableCollectionForUpdate(tx, collectionId);

      if (collection === undefined) {
        return { error: ERRORS.missing };
      }

      const removed = await tx
        .delete(collectionVideos)
        .where(matchesCollectionVideo(collectionId, youtubeId))
        .returning({ youtubeId: collectionVideos.youtubeId });

      if (removed.length === 0) {
        return { error: ERRORS.videoMissing };
      }

      return collection;
    });
  } catch {
    return ERRORS.remove;
  }

  if ('error' in result) {
    return result.error;
  }

  revalidatePathsAndRedirect(result, youtubeId);
}
