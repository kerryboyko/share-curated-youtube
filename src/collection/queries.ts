import 'server-only';

import { and, asc, desc, eq, isNotNull, sql } from 'drizzle-orm';
import { withDatabase } from '@/db';
import { collections, profiles } from '@/db/schema';
import { currentUserId } from '@/profile/queries';
import type { DatabaseTransaction } from '@/db';

const collectionFields = {
  id: collections.id,
  title: collections.title,
  slug: collections.slug,
  description: collections.description,
  visibility: collections.visibility,
  createdAt: collections.createdAt,
  updatedAt: collections.updatedAt,
};

// deliberately not async. It returns a query builder.
export function getOwnedCollectionForUpdate(tx: DatabaseTransaction, collectionId: string) {
  const ownedCollection = tx
    .select({
      slug: collections.slug,
      ownerId: collections.ownerId,
    })
    .from(collections)
    .where(and(eq(collections.id, collectionId), eq(collections.ownerId, currentUserId)))
    .for('update')
    .as('owned_collection');

  return tx
    .select({
      slug: ownedCollection.slug,
      username: profiles.username,
    })
    .from(ownedCollection)
    .innerJoin(profiles, eq(ownedCollection.ownerId, profiles.id));
}

export function getCurrentCollectionOwner(tx: DatabaseTransaction) {
  return tx
    .select({
      id: profiles.id,
      username: profiles.username,
    })
    .from(profiles)
    .where(and(eq(profiles.id, currentUserId), isNotNull(profiles.onboardingCompletedAt)))
    .limit(1);
}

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

export async function getEditableCollectionForUpdate(
  tx: DatabaseTransaction,
  collectionId: string,
) {
  const [collection] = await getOwnedCollectionForUpdate(tx, collectionId).where(
    isNotNull(profiles.onboardingCompletedAt),
  );
  return collection;
}
