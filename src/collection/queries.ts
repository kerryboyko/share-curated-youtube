import 'server-only';

import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { withDatabase } from '../db';
import { collections, profiles } from '../db/schema';
import { currentUserId } from '../profile/queries';

const collectionFields = {
  id: collections.id,
  title: collections.title,
  slug: collections.slug,
  description: collections.description,
  visibility: collections.visibility,
  createdAt: collections.createdAt,
  updatedAt: collections.updatedAt,
};

export async function getCollection(username: string, slug: string) {
  return withDatabase(
    async (tx) => {
      const [collection] = await tx
        .select({
          ...collectionFields,
          username: profiles.username,
          displayName: profiles.displayName,
          isOwner: sql<boolean>`coalesce(${collections.ownerId} = ${currentUserId}, false)`,
        })
        .from(collections)
        .innerJoin(profiles, eq(collections.ownerId, profiles.id))
        .where(and(eq(profiles.username, username), eq(collections.slug, slug)))
        .limit(1);

      return collection;
    },
    { username, slug },
  );
}

export async function getPublicCollections(username: string) {
  return withDatabase(async (tx) =>
    tx
      .select(collectionFields)
      .from(collections)
      .innerJoin(profiles, eq(collections.ownerId, profiles.id))
      .where(and(eq(profiles.username, username), eq(collections.visibility, 'public')))
      .orderBy(desc(collections.createdAt), asc(collections.slug)),
  );
}

export async function getCurrentUserCollections() {
  return withDatabase(async (tx) =>
    tx
      .select(collectionFields)
      .from(collections)
      .where(eq(collections.ownerId, currentUserId))
      .orderBy(desc(collections.updatedAt), asc(collections.slug)),
  );
}
