import { beforeEach, describe, expect, it, vi } from 'vitest';
import { withDatabase } from '@/db';
import { bob, db, signInAs } from '@tests/testDb';
import {
  collectionId,
  otherCollectionId,
  otherVideoId,
  seedCollections,
  seedVideos,
  videoId,
} from '@tests/videoFixtures';
import { getCollectionVideos, getNextVideoPosition } from './queries';

async function addEntry(
  id: string,
  youtubeId: string,
  position: number,
  commentary: string | null = null,
) {
  await db.query(
    `
      INSERT INTO curation.collection_videos (
        collection_id,
        youtube_id,
        position,
        commentary
      ) VALUES ($1, $2, $3, $4)
    `,
    [id, youtubeId, position, commentary],
  );
}

async function setVisibility(visibility: 'public' | 'private' | 'unlisted') {
  await db.query('UPDATE curation.collections SET visibility = $1 WHERE id = $2', [
    visibility,
    collectionId,
  ]);
}

vi.mock('server-only', () => ({}));

vi.mock('@/db', () => import('@tests/testDb'));

beforeEach(async () => {
  await seedCollections();
  await seedVideos();
});

describe('getNextVideoPosition', () => {
  it('starts an empty collection at position zero', async () => {
    const position = await withDatabase((tx) => getNextVideoPosition(tx, collectionId));

    expect(position).toBe(0);
  });

  it('appends a video after the existing position', async () => {
    await db.exec(`
      INSERT INTO curation.collection_videos (
        collection_id, youtube_id, position
      ) VALUES (
        '${collectionId}', '${videoId}', 0
      );
    `);

    const position = await withDatabase((tx) => getNextVideoPosition(tx, collectionId));

    expect(position).toBe(1);
  });

  it('appends after the highest position when gaps exist', async () => {
    await db.exec(`
      INSERT INTO curation.collection_videos (
        collection_id, youtube_id, position
      ) VALUES
        ('${collectionId}', '${videoId}', 2),
        ('${collectionId}', '${otherVideoId}', 7);
    `);

    const position = await withDatabase((tx) => getNextVideoPosition(tx, collectionId));

    expect(position).toBe(8);
  });
});

describe('getCollectionVideos', () => {
  it('returns an empty array for an empty collection', async () => {
    expect(await getCollectionVideos('alice', 'screenwriting')).toEqual([]);
  });

  it('returns an empty array for an unknown collection', async () => {
    expect(await getCollectionVideos('alice', 'missing')).toEqual([]);
  });

  it('returns an empty array for an unknown curator', async () => {
    await addEntry(collectionId, videoId, 0);

    expect(await getCollectionVideos('unknown', 'screenwriting')).toEqual([]);
  });

  it('retrieves shared metadata and collection-specific information', async () => {
    await db.query(
      `
        UPDATE curation.videos
        SET
          title = 'Visual Storytelling',
          channel_name = 'Example Channel',
          thumbnail_url = $1,
          duration_seconds = 600,
          metadata_fetched_at = now(),
          metadata_checked_at = now()
        WHERE youtube_id = $2
      `,
      [`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`, videoId],
    );

    await db.query(
      `
        INSERT INTO curation.collection_videos (
          collection_id,
          youtube_id,
          position,
          commentary,
          start_seconds,
          end_seconds
        ) VALUES ($1, $2, 0, 'An excellent example.', 90, 180)
      `,
      [collectionId, videoId],
    );

    expect(await getCollectionVideos('alice', 'screenwriting')).toEqual([
      {
        youtubeId: videoId,
        title: 'Visual Storytelling',
        channelName: 'Example Channel',
        thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        durationSeconds: 600,
        metadataFetchedAt: expect.any(Date),
        metadataCheckedAt: expect.any(Date),
        commentary: 'An excellent example.',
        position: 0,
        startSeconds: 90,
        endSeconds: 180,
      },
    ]);
  });

  it('retrieves videos whose metadata is unavailable', async () => {
    await addEntry(collectionId, videoId, 0);

    expect(await getCollectionVideos('alice', 'screenwriting')).toEqual([
      {
        youtubeId: videoId,
        title: null,
        channelName: null,
        thumbnailUrl: null,
        durationSeconds: null,
        metadataFetchedAt: null,
        metadataCheckedAt: null,
        commentary: null,
        position: 0,
        startSeconds: null,
        endSeconds: null,
      },
    ]);
  });

  it('returns videos in curator-defined order', async () => {
    await addEntry(collectionId, videoId, 1);
    await addEntry(collectionId, otherVideoId, 0);

    const entries = await getCollectionVideos('alice', 'screenwriting');

    expect(entries.map((entry) => entry.youtubeId)).toEqual([otherVideoId, videoId]);
  });

  it('preserves gaps in manually assigned positions', async () => {
    await addEntry(collectionId, videoId, 10);
    await addEntry(collectionId, otherVideoId, 3);

    const entries = await getCollectionVideos('alice', 'screenwriting');

    expect(entries.map((entry) => entry.position)).toEqual([3, 10]);
  });

  it('excludes videos from other collections', async () => {
    await addEntry(collectionId, videoId, 0);
    await addEntry(otherCollectionId, otherVideoId, 0);

    const entries = await getCollectionVideos('alice', 'screenwriting');

    expect(entries.map((entry) => entry.youtubeId)).toEqual([videoId]);
  });

  it('preserves independent commentary for the same video across collections', async () => {
    await addEntry(collectionId, videoId, 0, 'Alice’s interpretation.');
    await addEntry(otherCollectionId, videoId, 0, 'Bob’s interpretation.');

    expect(await getCollectionVideos('alice', 'screenwriting')).toMatchObject([
      {
        youtubeId: videoId,
        commentary: 'Alice’s interpretation.',
      },
    ]);

    signInAs(bob);

    expect(await getCollectionVideos('bob', 'documentaries')).toMatchObject([
      {
        youtubeId: videoId,
        commentary: 'Bob’s interpretation.',
      },
    ]);
  });

  it.each(['public', 'private', 'unlisted'] as const)(
    'allows the owner to retrieve videos from a %s collection',
    async (visibility) => {
      await setVisibility(visibility);
      await addEntry(collectionId, videoId, 0);

      expect(await getCollectionVideos('alice', 'screenwriting')).toHaveLength(1);
    },
  );

  it.each(['', bob])('allows visitor "%s" to retrieve public videos', async (actor) => {
    await setVisibility('public');
    await addEntry(collectionId, videoId, 0);

    signInAs(actor);

    expect(await getCollectionVideos('alice', 'screenwriting')).toHaveLength(1);
  });

  it.each(['', bob])(
    'allows visitor "%s" to retrieve unlisted videos by direct URL',
    async (actor) => {
      await setVisibility('unlisted');
      await addEntry(collectionId, videoId, 0);

      signInAs(actor);

      expect(await getCollectionVideos('alice', 'screenwriting')).toHaveLength(1);
    },
  );

  it.each(['', bob])('hides private videos from visitor "%s"', async (actor) => {
    await addEntry(collectionId, videoId, 0);

    signInAs(actor);

    expect(await getCollectionVideos('alice', 'screenwriting')).toEqual([]);
  });

  it('does not expose private commentary through a shared public video', async () => {
    await setVisibility('public');

    await addEntry(collectionId, videoId, 0, 'Public commentary.');
    await addEntry(otherCollectionId, videoId, 0, 'Private commentary.');

    signInAs('');

    expect(await getCollectionVideos('alice', 'screenwriting')).toMatchObject([
      {
        youtubeId: videoId,
        commentary: 'Public commentary.',
      },
    ]);

    expect(await getCollectionVideos('bob', 'documentaries')).toEqual([]);
  });

  it('distinguishes collections with identical slugs belonging to different curators', async () => {
    await db.query(
      `
        UPDATE curation.collections
        SET slug = 'screenwriting', visibility = 'public'
        WHERE id = $1
      `,
      [otherCollectionId],
    );

    await setVisibility('public');

    await addEntry(collectionId, videoId, 0);
    await addEntry(otherCollectionId, otherVideoId, 0);

    signInAs('');

    const aliceVideos = await getCollectionVideos('alice', 'screenwriting');
    const bobVideos = await getCollectionVideos('bob', 'screenwriting');

    expect(aliceVideos.map((entry) => entry.youtubeId)).toEqual([videoId]);
    expect(bobVideos.map((entry) => entry.youtubeId)).toEqual([otherVideoId]);
  });
});
