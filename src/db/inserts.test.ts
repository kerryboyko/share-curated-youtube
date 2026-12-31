import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { bob, db, signInAs, withDatabase } from '@tests/testDb';
import { collectionId, otherCollectionId, seedCollections, videoId } from '@tests/videoFixtures';
import { collectionVideoInserts, videoInserts } from './inserts';
import { collectionVideos } from './schema';

beforeEach(seedCollections);

describe('videoInserts', () => {
  it('inserts a video using only its YouTube ID', async () => {
    await withDatabase(async (tx) => {
      await tx.insert(videoInserts).values({ youtubeId: videoId });
    });

    const result = await db.query(
      'SELECT youtube_id, title, created_at FROM curation.videos WHERE youtube_id = $1',
      [videoId],
    );

    expect(result.rows).toEqual([
      {
        youtube_id: videoId,
        title: null,
        created_at: expect.any(Date),
      },
    ]);
  });

  it('allows multiple curators to reference an existing video', async () => {
    await withDatabase(async (tx) => {
      await tx.insert(videoInserts).values({ youtubeId: videoId }).onConflictDoNothing();
    });

    signInAs(bob);

    await withDatabase(async (tx) => {
      await tx.insert(videoInserts).values({ youtubeId: videoId }).onConflictDoNothing();
    });

    const result = await db.query('SELECT youtube_id FROM curation.videos');

    expect(result.rows).toEqual([{ youtube_id: videoId }]);
  });

  it('prevents anonymous video insertion', async () => {
    signInAs('');

    await expect(
      withDatabase(async (tx) => {
        await tx.insert(videoInserts).values({ youtubeId: videoId });
      }),
    ).rejects.toMatchObject({
      cause: expect.objectContaining({ code: '42501' }),
    });
  });
});

describe('collectionVideoInserts', () => {
  beforeEach(async () => {
    await withDatabase(async (tx) => {
      await tx.insert(videoInserts).values({ youtubeId: videoId });
    });
  });

  it('adds a video to an owned collection', async () => {
    const result = await withDatabase(async (tx) => {
      await tx.insert(collectionVideoInserts).values({
        collectionId,
        youtubeId: videoId,
        commentary: 'An **excellent** example.',
        position: 0,
        startSeconds: 30,
        endSeconds: 90,
      });

      return tx
        .select()
        .from(collectionVideos)
        .where(eq(collectionVideos.collectionId, collectionId));
    });

    expect(result).toMatchObject([
      {
        collectionId,
        youtubeId: videoId,
        commentary: 'An **excellent** example.',
        position: 0,
        startSeconds: 30,
        endSeconds: 90,
        createdAt: expect.any(Date),
        updatedAt: expect.any(Date),
      },
    ]);
  });

  it('allows videos without commentary or timestamps', async () => {
    const result = await withDatabase(async (tx) => {
      await tx.insert(collectionVideoInserts).values({
        collectionId,
        youtubeId: videoId,
        position: 0,
      });

      return tx.select().from(collectionVideos);
    });

    expect(result).toMatchObject([
      {
        commentary: null,
        startSeconds: null,
        endSeconds: null,
      },
    ]);
  });

  it('prevents insertion into another curator’s collection', async () => {
    await expect(
      withDatabase(async (tx) => {
        await tx.insert(collectionVideoInserts).values({
          collectionId: otherCollectionId,
          youtubeId: videoId,
          position: 0,
        });
      }),
    ).rejects.toMatchObject({
      cause: expect.objectContaining({ code: '42501' }),
    });
  });
});
