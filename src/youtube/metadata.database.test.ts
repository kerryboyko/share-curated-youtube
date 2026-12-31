import { sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { alice, bob, db, signInAs, withDatabase } from '@tests/testDb';
import {
  collectionId,
  getStoredMetadata,
  metadata,
  type Metadata,
  otherCollectionId,
  otherVideoId,
  seedSharedVideo,
  seedVideoFixtures,
  videoId,
} from '@tests/videoFixtures';

async function claimMetadataRefresh(id = videoId): Promise<string | null> {
  const result = await withDatabase(async (tx) => {
    const [row] = await tx.execute(sql`SELECT curation.claim_metadata_refresh(${id}) AS claim`);

    return row;
  });

  return z.object({ claim: z.string().nullable() }).parse(result).claim;
}

async function requireClaim(id = videoId): Promise<string> {
  const claim = await claimMetadataRefresh(id);

  if (claim === null) {
    throw new Error('Expected to acquire a metadata refresh claim.');
  }

  return claim;
}

async function saveVideoMetadata(
  claim: string | null,
  values: Metadata = metadata,
  id = videoId,
): Promise<boolean> {
  const result = await withDatabase(async (tx) => {
    const [row] = await tx.execute(sql`
      SELECT curation.save_video_metadata(
        ${id},
        ${claim},
        ${values.title},
        ${values.channelName},
        ${values.thumbnailUrl}
      ) AS saved
    `);

    return row;
  });

  return z.object({ saved: z.boolean() }).parse(result).saved;
}

beforeEach(seedVideoFixtures);

describe('claim_metadata_refresh', () => {
  it('claims a video whose metadata has never been fetched', async () => {
    const claim = await claimMetadataRefresh();

    expect(claim).toEqual(expect.any(String));

    const stored = await getStoredMetadata();

    expect(stored.metadataCheckedAt).toEqual(expect.any(Date));
    expect(stored.metadataFetchedAt).toBeNull();
  });

  it('rejects a second claim within the retry interval', async () => {
    await requireClaim();

    expect(await claimMetadataRefresh()).toBeNull();
  });

  it('does not replace the timestamp of an existing claim', async () => {
    await requireClaim();

    const original = await getStoredMetadata();

    await claimMetadataRefresh();

    expect(await getStoredMetadata()).toEqual(original);
  });

  it('rejects a claim for a missing video', async () => {
    expect(await claimMetadataRefresh('XXXXXXXXXXX')).toBeNull();
  });

  it('rejects a claim for a video without collection membership', async () => {
    await db.exec(`
      DELETE FROM curation.collection_videos
      WHERE youtube_id = '${videoId}';
    `);

    expect(await claimMetadataRefresh()).toBeNull();
  });

  it.each(['', bob])('rejects unauthorized claims (%s)', async (id) => {
    signInAs(id);

    expect(await claimMetadataRefresh()).toBeNull();

    const stored = await getStoredMetadata();

    expect(stored.metadataCheckedAt).toBeNull();
  });

  it('rejects claims on a public video belonging to another curator', async () => {
    await db.exec(`
      UPDATE curation.collections
      SET visibility = 'public'
      WHERE id = '${collectionId}';
    `);

    signInAs(bob);

    expect(await claimMetadataRefresh()).toBeNull();
  });

  it('allows another curator to claim a video in their own collection', async () => {
    signInAs(bob);

    expect(await claimMetadataRefresh(otherVideoId)).toEqual(expect.any(String));
  });

  it('rejects a claim when metadata is still fresh', async () => {
    await db.exec(`
      UPDATE curation.videos
      SET
        metadata_fetched_at = now() - interval '12 hours',
        metadata_checked_at = now() - interval '12 hours'
      WHERE youtube_id = '${videoId}';
    `);

    expect(await claimMetadataRefresh()).toBeNull();
  });

  it('allows a claim when metadata is stale', async () => {
    await db.exec(`
      UPDATE curation.videos
      SET
        metadata_fetched_at = now() - interval '25 hours',
        metadata_checked_at = now() - interval '25 hours'
      WHERE youtube_id = '${videoId}';
    `);

    expect(await claimMetadataRefresh()).toEqual(expect.any(String));
  });

  it('allows a retry after an unsuccessful metadata lookup', async () => {
    await db.exec(`
      UPDATE curation.videos
      SET metadata_checked_at = now() - interval '61 minutes'
      WHERE youtube_id = '${videoId}';
    `);

    expect(await claimMetadataRefresh()).toEqual(expect.any(String));
  });

  it('respects the retry interval when refreshing stale metadata', async () => {
    await db.exec(`
      UPDATE curation.videos
      SET
        metadata_fetched_at = now() - interval '3 days',
        metadata_checked_at = now() - interval '30 minutes'
      WHERE youtube_id = '${videoId}';
    `);

    expect(await claimMetadataRefresh()).toBeNull();
  });

  it('permits only one of several competing refresh attempts', async () => {
    const claims = await Promise.all([
      claimMetadataRefresh(),
      claimMetadataRefresh(),
      claimMetadataRefresh(),
    ]);

    expect(claims.filter((claim) => claim !== null)).toHaveLength(1);
    expect(claims.filter((claim) => claim === null)).toHaveLength(2);
  });
});

describe('save_video_metadata', () => {
  it('saves metadata using a valid claim', async () => {
    const claim = await requireClaim();

    expect(await saveVideoMetadata(claim)).toBe(true);

    expect(await getStoredMetadata()).toMatchObject({
      ...metadata,
      metadataFetchedAt: expect.any(Date),
      metadataCheckedAt: expect.any(Date),
    });
  });

  it('records a successful retrieval at or after the claim time', async () => {
    const claim = await requireClaim();

    await saveVideoMetadata(claim);

    const stored = await getStoredMetadata();

    expect(stored.metadataFetchedAt?.getTime()).toBeGreaterThanOrEqual(new Date(claim).getTime());
  });

  it('accepts metadata without a thumbnail', async () => {
    const claim = await requireClaim();

    expect(
      await saveVideoMetadata(claim, {
        ...metadata,
        thumbnailUrl: null,
      }),
    ).toBe(true);

    expect(await getStoredMetadata()).toMatchObject({
      title: metadata.title,
      channelName: metadata.channelName,
      thumbnailUrl: null,
    });
  });

  it('rejects a missing claim', async () => {
    expect(await saveVideoMetadata(null)).toBe(false);
  });

  it('rejects a fabricated claim', async () => {
    await requireClaim();

    expect(await saveVideoMetadata('2000-01-01T00:00:00Z')).toBe(false);
  });

  it('rejects a claim for a different video', async () => {
    const claim = await requireClaim();

    expect(await saveVideoMetadata(claim, metadata, otherVideoId)).toBe(false);
  });

  it('rejects an expired claim', async () => {
    const result = await db.query<{ claim: string }>(
      `
        UPDATE curation.videos
        SET metadata_checked_at = now() - interval '61 minutes'
        WHERE youtube_id = $1
        RETURNING metadata_checked_at::text AS claim
      `,
      [videoId],
    );

    expect(await saveVideoMetadata(result.rows[0].claim)).toBe(false);
  });

  it('rejects a previously consumed claim', async () => {
    const claim = await requireClaim();

    expect(await saveVideoMetadata(claim)).toBe(true);

    expect(
      await saveVideoMetadata(claim, {
        ...metadata,
        title: 'Replacement title',
      }),
    ).toBe(false);

    expect((await getStoredMetadata()).title).toBe(metadata.title);
  });

  it('prevents a delayed response from overwriting newer metadata', async () => {
    const originalClaim = await requireClaim();

    await db.exec(`
      UPDATE curation.videos
      SET metadata_checked_at = now() - interval '61 minutes'
      WHERE youtube_id = '${videoId}';
    `);

    const replacementClaim = await requireClaim();

    expect(replacementClaim).not.toBe(originalClaim);

    expect(
      await saveVideoMetadata(replacementClaim, {
        ...metadata,
        title: 'New metadata',
      }),
    ).toBe(true);

    expect(
      await saveVideoMetadata(originalClaim, {
        ...metadata,
        title: 'Old metadata',
      }),
    ).toBe(false);

    expect((await getStoredMetadata()).title).toBe('New metadata');
  });

  it.each(['', bob])('rejects unauthorized metadata updates (%s)', async (id) => {
    const claim = await requireClaim();

    signInAs(id);

    expect(await saveVideoMetadata(claim)).toBe(false);

    expect(await getStoredMetadata()).toMatchObject({
      title: null,
      channelName: null,
      thumbnailUrl: null,
      metadataFetchedAt: null,
    });
  });

  it('rejects updates after the collection has been deleted', async () => {
    const claim = await requireClaim();

    await db.exec(`
      DELETE FROM curation.collections
      WHERE id = '${collectionId}';
    `);

    expect(await saveVideoMetadata(claim)).toBe(false);
  });

  it('rejects updates after the video has been removed from the collection', async () => {
    const claim = await requireClaim();

    await db.exec(`
      DELETE FROM curation.collection_videos
      WHERE collection_id = '${collectionId}'
        AND youtube_id = '${videoId}';
    `);

    expect(await saveVideoMetadata(claim)).toBe(false);
  });

  it.each([null, '', '   '])('rejects a missing or blank title (%s)', async (title) => {
    const claim = await requireClaim();

    expect(await saveVideoMetadata(claim, { ...metadata, title })).toBe(false);
  });

  it.each([null, '', '   '])(
    'rejects a missing or blank channel name (%s)',
    async (channelName) => {
      const claim = await requireClaim();

      expect(await saveVideoMetadata(claim, { ...metadata, channelName })).toBe(false);
    },
  );

  it('preserves existing metadata when a refresh fails', async () => {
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

    await requireClaim();

    const stored = await getStoredMetadata();

    expect(stored.title).toBe(original.title);
    expect(stored.channelName).toBe(original.channelName);
    expect(stored.metadataFetchedAt).toEqual(original.metadataFetchedAt);
    expect(stored.metadataCheckedAt).not.toEqual(original.metadataCheckedAt);
  });
});

describe('Shared video metadata', () => {
  beforeEach(seedSharedVideo);

  it('shares cached metadata between curators', async () => {
    const claim = await requireClaim();

    await saveVideoMetadata(claim);

    signInAs(bob);

    const result = await withDatabase(async (tx) =>
      tx.execute(sql`
        SELECT title, channel_name AS "channelName"
        FROM curation.videos
        WHERE youtube_id = ${videoId}
      `),
    );

    expect(result).toEqual([
      {
        title: metadata.title,
        channelName: metadata.channelName,
      },
    ]);
  });

  it('prevents duplicate refreshes across curators', async () => {
    await requireClaim();

    signInAs(bob);

    expect(await claimMetadataRefresh()).toBeNull();
  });

  it('allows either curator to initiate a refresh', async () => {
    signInAs(bob);

    const claim = await requireClaim();

    expect(await saveVideoMetadata(claim)).toBe(true);

    signInAs(alice);

    expect(await claimMetadataRefresh()).toBeNull();
  });

  it('does not reveal another curator’s private collection membership', async () => {
    signInAs(bob);

    const result = await withDatabase(async (tx) =>
      tx.execute(sql`
        SELECT collection_id AS "collectionId"
        FROM curation.collection_videos
        WHERE youtube_id = ${videoId}
      `),
    );

    expect(result).toEqual([{ collectionId: otherCollectionId }]);
  });

  it('retains shared metadata when one curator deletes their collection', async () => {
    const claim = await requireClaim();

    await saveVideoMetadata(claim);

    await db.exec(`
      DELETE FROM curation.collections
      WHERE id = '${collectionId}';
    `);

    signInAs(bob);

    const result = await withDatabase(async (tx) =>
      tx.execute(sql`
        SELECT title
        FROM curation.videos
        WHERE youtube_id = ${videoId}
      `),
    );

    expect(result).toEqual([{ title: metadata.title }]);
  });
});

describe('Video metadata permissions', () => {
  it('prevents direct metadata updates through the application role', async () => {
    await expect(
      withDatabase(async (tx) =>
        tx.execute(sql`
          UPDATE curation.videos
          SET title = 'Unauthorized title'
          WHERE youtube_id = ${videoId}
        `),
      ),
    ).rejects.toMatchObject({
      cause: expect.objectContaining({ code: '42501' }),
    });
  });

  it('prevents direct modification of refresh timestamps', async () => {
    await expect(
      withDatabase(async (tx) =>
        tx.execute(sql`
          UPDATE curation.videos
          SET metadata_checked_at = NULL
          WHERE youtube_id = ${videoId}
        `),
      ),
    ).rejects.toMatchObject({
      cause: expect.objectContaining({ code: '42501' }),
    });
  });

  it.each(['anon', 'authenticated'])(
    'denies metadata function execution to the %s role',
    async (role) => {
      const result = await db.query<{ claim: boolean; save: boolean }>(
        `
          SELECT
            has_function_privilege(
              $1::name,
              'curation.claim_metadata_refresh(text)',
              'EXECUTE'
            ) AS claim,
            has_function_privilege(
              $1::name,
              'curation.save_video_metadata(text,text,text,text,text)',
              'EXECUTE'
            ) AS save
        `,
        [role],
      );

      expect(result.rows[0]).toEqual({
        claim: false,
        save: false,
      });
    },
  );

  it('allows the application to insert a video ID', async () => {
    const newVideoId = 'ABCDEFGHIJK';

    await withDatabase(async (tx) => {
      await tx.execute(sql`
      INSERT INTO curation.videos (youtube_id)
      VALUES (${newVideoId})
    `);
    });

    expect(await getStoredMetadata(newVideoId)).toEqual({
      title: null,
      channelName: null,
      thumbnailUrl: null,
      metadataFetchedAt: null,
      metadataCheckedAt: null,
    });
  });

  it.each([
    'title',
    'channel_name',
    'thumbnail_url',
    'duration_seconds',
    'metadata_fetched_at',
    'metadata_checked_at',
    'created_at',
    'updated_at',
  ])('denies direct insertion into %s', async (column) => {
    const result = await db.query<{ permitted: boolean }>(
      `
      SELECT has_column_privilege(
        'scy_app',
        'curation.videos',
        $1::text,
        'INSERT'
      ) AS permitted
    `,
      [column],
    );

    expect(result.rows[0].permitted).toBe(false);
  });

  it('rejects attempts to supply metadata during insertion', async () => {
    await expect(
      withDatabase(async (tx) => {
        await tx.execute(sql`
        INSERT INTO curation.videos (youtube_id, title)
        VALUES ('ABCDEFGHIJK', 'Unauthorized title')
      `);
      }),
    ).rejects.toMatchObject({
      cause: expect.objectContaining({ code: '42501' }),
    });
  });
});
