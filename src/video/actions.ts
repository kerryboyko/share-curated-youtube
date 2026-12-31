'use server';

import { isNotNull } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getOwnedCollectionForUpdate } from '@/collection/queries';
import { withDatabase } from '@/db';
import { collectionVideoInserts, videoInserts } from '@/db/inserts';
import { profiles } from '@/db/schema';
import { refreshVideoMetadata } from '@/youtube/metadata';
import { getNextVideoPosition } from './queries';
import { addVideoSchema } from './validation';

const collectionIdSchema = z.uuid();

const ERRORS = {
  missing: 'Collection not found or you do not have permission to edit it.',
  duplicate: 'This video is already in your collection.',
  timestamp: 'The selected timestamps fall outside the video duration.',
  save: 'Could not add the video. Please try again.',
};

interface CollectionLocation {
  username: string;
  slug: string;
}

type AddVideoResult = CollectionLocation | { error: string };

function isCheckViolation(error: unknown): boolean {
  const cause = error instanceof Error ? error.cause : null;

  return [error, cause].some(
    (value) =>
      value !== null && typeof value === 'object' && 'code' in value && value.code === '23514',
  );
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

  let result: AddVideoResult;

  try {
    result = await withDatabase(async (tx) => {
      const [collection] = await getOwnedCollectionForUpdate(tx, collectionId).where(
        isNotNull(profiles.onboardingCompletedAt),
      );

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

      return {
        username: collection.username,
        slug: collection.slug,
      };
    });
  } catch (error) {
    return isCheckViolation(error) ? ERRORS.timestamp : ERRORS.save;
  }

  if ('error' in result) {
    return result.error;
  }

  // Metadata retrieval is best-effort. The video has already been saved.
  // We swallow the exception here because saying the video "failed to save" (because it already exists),
  // would be misleading and encourage the user to submit it again.
  await refreshVideoMetadata(youtubeId).catch(() => undefined);

  const collectionPath = `/${result.username}/c/${result.slug}`;

  revalidatePath(collectionPath);
  revalidatePath(`/${result.username}`);
  revalidatePath(`/${result.username}/collections`);

  redirect(collectionPath);
}
