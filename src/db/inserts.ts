import {
  collectionVideoWriteColumns,
  collectionWriteColumns,
  curation,
  videoWriteColumns,
} from './schema';

export const collectionInserts = curation.table('collections', collectionWriteColumns());

export const videoInserts = curation.table('videos', videoWriteColumns());

export const collectionVideoInserts = curation.table(
  'collection_videos',
  collectionVideoWriteColumns(),
);
