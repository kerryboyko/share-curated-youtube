import 'server-only';

import { and, asc, eq, max, type SQL } from 'drizzle-orm';
import { withDatabase, type DatabaseTransaction } from '@/db';
import { collections, collectionVideos, profiles, videos } from '@/db/schema';

export async function getNextVideoPosition(
  tx: DatabaseTransaction,
  collectionId: string,
): Promise<number> {
  const [result] = await tx
    .select({
      lastPosition: max(collectionVideos.position),
      // use max, not count. Removing a video could create gaps in the ordering, resulting in collisions.
      // We'll address position normalization when implementing manual ordering.
    })
    .from(collectionVideos)
    .where(eq(collectionVideos.collectionId, collectionId));

  if (result.lastPosition === null) {
    return 0;
  }

  return result.lastPosition + 1;
}

export async function getCollectionVideos(username: string, slug: string) {
  return withDatabase(
    async (tx) =>
      tx
        .select({
          youtubeId: videos.youtubeId,
          title: videos.title,
          channelName: videos.channelName,
          thumbnailUrl: videos.thumbnailUrl,
          durationSeconds: videos.durationSeconds,
          metadataFetchedAt: videos.metadataFetchedAt,
          metadataCheckedAt: videos.metadataCheckedAt,
          commentary: collectionVideos.commentary,
          position: collectionVideos.position,
          startSeconds: collectionVideos.startSeconds,
          endSeconds: collectionVideos.endSeconds,
        })
        .from(collectionVideos)
        .innerJoin(videos, eq(collectionVideos.youtubeId, videos.youtubeId))
        .innerJoin(collections, eq(collectionVideos.collectionId, collections.id))
        .innerJoin(profiles, eq(collections.ownerId, profiles.id))
        .where(and(eq(profiles.username, username), eq(collections.slug, slug)))
        .orderBy(asc(collectionVideos.position)),
    { username, slug },
  );
}

export function matchesCollectionVideo(
  collectionId: string,
  youtubeId: string,
): SQL<unknown> | undefined {
  return and(
    eq(collectionVideos.collectionId, collectionId),
    eq(collectionVideos.youtubeId, youtubeId),
  );
}

export type CollectionVideo = Awaited<ReturnType<typeof getCollectionVideos>>[number];
