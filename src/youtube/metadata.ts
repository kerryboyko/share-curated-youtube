import 'server-only';

import { sql } from 'drizzle-orm';
import { withDatabase } from '@/db';
import { getYoutubeMetadata, type YoutubeMetadata } from './oembed';

export type MetadataRefreshResult =
  | { status: 'refreshed' }
  | { status: 'skipped' }
  | { status: 'unavailable' }
  | { status: 'failed' }
  | { status: 'superseded' };

async function claimMetadataRefresh(videoId: string): Promise<string | null> {
  return withDatabase(async (tx) => {
    const [row] = await tx.execute<{ claim: string | null }>(
      sql`SELECT curation.claim_metadata_refresh(${videoId}) AS claim`,
    );

    return row.claim;
  });
}

async function saveVideoMetadata(
  videoId: string,
  claim: string,
  metadata: YoutubeMetadata,
): Promise<boolean> {
  return withDatabase(async (tx) => {
    const [row] = await tx.execute<{ saved: boolean }>(sql`
      SELECT curation.save_video_metadata(
        ${videoId},
        ${claim},
        ${metadata.title},
        ${metadata.channelName},
        ${metadata.thumbnailUrl}
      ) AS saved
    `);

    return row.saved;
  });
}

export async function refreshVideoMetadata(videoId: string): Promise<MetadataRefreshResult> {
  const claim = await claimMetadataRefresh(videoId);

  if (claim === null) {
    return { status: 'skipped' };
  }

  const result = await getYoutubeMetadata(videoId);

  if (!result.success) {
    if (result.reason === 'unavailable') {
      return { status: 'unavailable' };
    }

    return { status: 'failed' };
  }

  const saved = await saveVideoMetadata(videoId, claim, result.metadata);

  if (!saved) {
    return { status: 'superseded' };
  }

  return { status: 'refreshed' };
}
