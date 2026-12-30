/* 
We currently have two distinct concepts:
- videos: Shared information about a YouTube video
- collection_videos:	A curator's relationship with that video

However, our existing RLS policy on videos only permits reading metadata when the requesting user can see at least one collection containing that video.

Imagine:
1. Alice adds a video to a private collection.
2. We retrieve and store its metadata.
3. Bob independently adds the same video.
4. Bob cannot see Alice's collection, so his metadata lookup returns nothing.
5. We unnecessarily contact YouTube again.

Let's cache the metadata while preserving privacy guarantees. 
*/

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export const METADATA_REFRESH_INTERVAL = DAY;
export const METADATA_RETRY_INTERVAL = HOUR;
export const METADATA_MAX_AGE = 28 * DAY;

interface MetadataTimestamps {
  metadataFetchedAt: Date | null;
  metadataCheckedAt: Date | null;
}

export type MetadataCacheStatus = 'missing' | 'fresh' | 'stale' | 'expired';

// Can we still display the cached metadata?
export function getMetadataCacheStatus(
  metadataFetchedAt: Date | null,
  now = new Date(),
): MetadataCacheStatus {
  if (metadataFetchedAt === null) {
    return 'missing';
  }

  const age = now.getTime() - metadataFetchedAt.getTime();

  if (age >= METADATA_MAX_AGE) {
    return 'expired';
  }

  if (age >= METADATA_REFRESH_INTERVAL) {
    return 'stale';
  }

  return 'fresh';
}

// Should we contact YouTube?
export function shouldRefreshMetadata(
  { metadataFetchedAt, metadataCheckedAt }: MetadataTimestamps,
  now = new Date(),
): boolean {
  const status = getMetadataCacheStatus(metadataFetchedAt, now);

  if (status === 'fresh') {
    return false;
  }

  if (metadataCheckedAt === null) {
    return true;
  }

  const elapsed = now.getTime() - metadataCheckedAt.getTime();

  return elapsed >= METADATA_RETRY_INTERVAL;
}
