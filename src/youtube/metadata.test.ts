import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bob, db, signInAs, withDatabase } from '@tests/testDb';
import {
  collectionId,
  getStoredMetadata,
  metadata,
  seedSharedVideo,
  seedVideoFixtures,
  videoId,
} from '@tests/videoFixtures';
import { refreshVideoMetadata } from './metadata';
import { getYoutubeMetadata } from './oembed';

vi.mock('server-only', () => ({}));

vi.mock('@/db', () => import('@tests/testDb'));

vi.mock('./oembed', () => ({
  getYoutubeMetadata: vi.fn<typeof getYoutubeMetadata>(),
}));

beforeEach(async () => {
  vi.clearAllMocks();

  vi.mocked(getYoutubeMetadata).mockResolvedValue({
    success: true,
    metadata,
  });

  await seedVideoFixtures();
});

describe('refreshVideoMetadata', () => {
  it('retrieves and persists missing metadata', async () => {
    expect(await refreshVideoMetadata(videoId)).toEqual({
      status: 'refreshed',
    });

    expect(getYoutubeMetadata).toHaveBeenCalledExactlyOnceWith(videoId);

    expect(await getStoredMetadata()).toMatchObject({
      ...metadata,
      metadataFetchedAt: expect.any(Date),
      metadataCheckedAt: expect.any(Date),
    });
  });

  it('uses separate database transactions for claiming and saving', async () => {
    await refreshVideoMetadata(videoId);

    expect(withDatabase).toHaveBeenCalledTimes(2);
  });

  it('skips metadata retrieval for a missing video', async () => {
    expect(await refreshVideoMetadata('XXXXXXXXXXX')).toEqual({
      status: 'skipped',
    });

    expect(getYoutubeMetadata).not.toHaveBeenCalled();
  });

  it.each(['', bob])('skips unauthorized refreshes (%s)', async (id) => {
    signInAs(id);

    expect(await refreshVideoMetadata(videoId)).toEqual({
      status: 'skipped',
    });

    expect(getYoutubeMetadata).not.toHaveBeenCalled();
  });

  it('does not contact YouTube when metadata is fresh', async () => {
    await refreshVideoMetadata(videoId);

    vi.clearAllMocks();

    expect(await refreshVideoMetadata(videoId)).toEqual({
      status: 'skipped',
    });

    expect(getYoutubeMetadata).not.toHaveBeenCalled();
    expect(withDatabase).toHaveBeenCalledTimes(1);
  });

  it('refreshes stale metadata', async () => {
    await db.exec(`
      UPDATE curation.videos
      SET
        title = 'Old title',
        channel_name = 'Old channel',
        metadata_fetched_at = now() - interval '25 hours',
        metadata_checked_at = now() - interval '25 hours'
      WHERE youtube_id = '${videoId}';
    `);

    expect(await refreshVideoMetadata(videoId)).toEqual({
      status: 'refreshed',
    });

    expect(getYoutubeMetadata).toHaveBeenCalledExactlyOnceWith(videoId);

    expect(await getStoredMetadata()).toMatchObject(metadata);
  });

  it('supports videos without thumbnails', async () => {
    vi.mocked(getYoutubeMetadata).mockResolvedValueOnce({
      success: true,
      metadata: {
        ...metadata,
        thumbnailUrl: null,
      },
    });

    expect(await refreshVideoMetadata(videoId)).toEqual({
      status: 'refreshed',
    });

    expect(await getStoredMetadata()).toMatchObject({
      title: metadata.title,
      channelName: metadata.channelName,
      thumbnailUrl: null,
    });
  });

  it('reports an unavailable video', async () => {
    vi.mocked(getYoutubeMetadata).mockResolvedValueOnce({
      success: false,
      reason: 'unavailable',
    });

    expect(await refreshVideoMetadata(videoId)).toEqual({
      status: 'unavailable',
    });

    expect(await getStoredMetadata()).toMatchObject({
      title: null,
      channelName: null,
      thumbnailUrl: null,
      metadataFetchedAt: null,
      metadataCheckedAt: expect.any(Date),
    });
  });

  it.each(['service-error', 'invalid-response', 'invalid-id'] as const)(
    'handles unsuccessful metadata retrieval (%s)',
    async (reason) => {
      vi.mocked(getYoutubeMetadata).mockResolvedValueOnce({
        success: false,
        reason,
      });

      expect(await refreshVideoMetadata(videoId)).toEqual({
        status: 'failed',
      });

      expect(withDatabase).toHaveBeenCalledTimes(1);

      expect(await getStoredMetadata()).toMatchObject({
        title: null,
        metadataFetchedAt: null,
        metadataCheckedAt: expect.any(Date),
      });
    },
  );

  it('respects the retry interval after a failed lookup', async () => {
    vi.mocked(getYoutubeMetadata).mockResolvedValueOnce({
      success: false,
      reason: 'service-error',
    });

    expect(await refreshVideoMetadata(videoId)).toEqual({
      status: 'failed',
    });

    expect(await refreshVideoMetadata(videoId)).toEqual({
      status: 'skipped',
    });

    expect(getYoutubeMetadata).toHaveBeenCalledTimes(1);
  });

  it('retries a failed lookup after the retry interval expires', async () => {
    await db.exec(`
      UPDATE curation.videos
      SET metadata_checked_at = now() - interval '61 minutes'
      WHERE youtube_id = '${videoId}';
    `);

    expect(await refreshVideoMetadata(videoId)).toEqual({
      status: 'refreshed',
    });

    expect(getYoutubeMetadata).toHaveBeenCalledExactlyOnceWith(videoId);
  });

  it('preserves existing metadata when YouTube is unavailable', async () => {
    await db.exec(`
      UPDATE curation.videos
      SET
        title = 'Original title',
        channel_name = 'Original channel',
        metadata_fetched_at = now() - interval '3 days',
        metadata_checked_at = now() - interval '3 days'
      WHERE youtube_id = '${videoId}';
    `);

    const original = await getStoredMetadata();

    vi.mocked(getYoutubeMetadata).mockResolvedValueOnce({
      success: false,
      reason: 'service-error',
    });

    expect(await refreshVideoMetadata(videoId)).toEqual({
      status: 'failed',
    });

    expect(await getStoredMetadata()).toMatchObject({
      title: original.title,
      channelName: original.channelName,
      metadataFetchedAt: original.metadataFetchedAt,
    });
  });

  it('shares cached metadata across curators', async () => {
    await seedSharedVideo();

    expect(await refreshVideoMetadata(videoId)).toEqual({
      status: 'refreshed',
    });

    signInAs(bob);

    expect(await refreshVideoMetadata(videoId)).toEqual({
      status: 'skipped',
    });

    expect(getYoutubeMetadata).toHaveBeenCalledTimes(1);
  });

  it('discards a response when the collection is deleted during retrieval', async () => {
    vi.mocked(getYoutubeMetadata).mockImplementationOnce(async () => {
      await db.exec(`
        DELETE FROM curation.collections
        WHERE id = '${collectionId}';
      `);

      return {
        success: true,
        metadata,
      };
    });

    expect(await refreshVideoMetadata(videoId)).toEqual({
      status: 'superseded',
    });

    expect(await getStoredMetadata()).toMatchObject({
      title: null,
      metadataFetchedAt: null,
    });
  });

  it('discards a response when another refresh supersedes its claim', async () => {
    vi.mocked(getYoutubeMetadata).mockImplementationOnce(async () => {
      await db.exec(`
        UPDATE curation.videos
        SET metadata_checked_at = metadata_checked_at + interval '1 second'
        WHERE youtube_id = '${videoId}';
      `);

      return {
        success: true,
        metadata,
      };
    });

    expect(await refreshVideoMetadata(videoId)).toEqual({
      status: 'superseded',
    });

    expect(await getStoredMetadata()).toMatchObject({
      title: null,
      metadataFetchedAt: null,
    });
  });

  it('propagates unexpected database errors', async () => {
    const error = new Error('Database connection failed');

    withDatabase.mockRejectedValueOnce(error);

    await expect(refreshVideoMetadata(videoId)).rejects.toBe(error);

    expect(getYoutubeMetadata).not.toHaveBeenCalled();
  });
});
