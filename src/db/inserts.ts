import { collectionWriteColumns, curation } from './schema';

export const collectionInserts = curation.table('collections', collectionWriteColumns());
