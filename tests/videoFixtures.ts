import { alice, bob, db } from './testDb';

export const videoId = 'dQw4w9WgXcQ';
export const otherVideoId = 'abcdefghijk';

export const collectionId = '20000000-0000-4000-8000-000000000001';
export const otherCollectionId = '20000000-0000-4000-8000-000000000002';

export const metadata = {
  title: 'Example video',
  channelName: 'Example channel',
  thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
};

export interface Metadata {
  title: string | null;
  channelName: string | null;
  thumbnailUrl: string | null;
}

export interface StoredMetadata extends Metadata {
  metadataFetchedAt: Date | null;
  metadataCheckedAt: Date | null;
}

export async function seedCollections(): Promise<void> {
  await db.exec(`
    INSERT INTO curation.collections (
      id, owner_id, title, slug, visibility
    ) VALUES
      ('${collectionId}', '${alice}', 'Screenwriting', 'screenwriting', 'private'),
      ('${otherCollectionId}', '${bob}', 'Documentaries', 'documentaries', 'private');
  `);
}

export async function seedVideos(): Promise<void> {
  await db.exec(`
    INSERT INTO curation.videos (youtube_id)
    VALUES
      ('${videoId}'),
      ('${otherVideoId}');
  `);
}

export async function seedCollectionVideos(): Promise<void> {
  await db.exec(`
    INSERT INTO curation.collection_videos (
      collection_id, youtube_id, position
    ) VALUES
      ('${collectionId}', '${videoId}', 0),
      ('${otherCollectionId}', '${otherVideoId}', 0);
  `);
}

export async function seedVideoFixtures(): Promise<void> {
  await seedCollections();
  await seedVideos();
  await seedCollectionVideos();
}

export async function seedSharedVideo(): Promise<void> {
  await db.exec(`
    INSERT INTO curation.collection_videos (
      collection_id, youtube_id, position
    ) VALUES (
      '${otherCollectionId}', '${videoId}', 1
    );
  `);
}

export async function getStoredMetadata(id = videoId): Promise<StoredMetadata> {
  const result = await db.query<StoredMetadata>(
    `
      SELECT
        title,
        channel_name AS "channelName",
        thumbnail_url AS "thumbnailUrl",
        metadata_fetched_at AS "metadataFetchedAt",
        metadata_checked_at AS "metadataCheckedAt"
      FROM curation.videos
      WHERE youtube_id = $1
    `,
    [id],
  );

  const [stored] = result.rows;

  if (stored === undefined) {
    throw new Error(`Video fixture not found: ${id}`);
  }

  return stored;
}
