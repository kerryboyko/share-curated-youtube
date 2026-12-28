'use server';

import { and, eq, isNotNull, notExists, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { withDatabase } from '../db';
import { collections, profiles } from '../db/schema';
import { currentUserId } from '../profile/queries';
import { collectionSchema, collectionSlugSchema } from './validation';

const ERRORS = {
  unavailable: 'You already have a collection with that URL.',
  unauthorized: 'Please sign in and complete your profile.',
  missing: 'Collection not found or you do not have permission to edit it.',
  stale: 'This collection has changed. Reload the page.',
  confirmChange: 'Confirm the change to your collection URL.',
  confirmDelete: 'Enter the collection URL slug to confirm deletion.',
  save: 'Could not save your collection. Please try again.',
  delete: 'Could not delete your collection. Please try again.',
};

const collectionIdSchema = z.uuid();

function isUniqueViolation(error: unknown): boolean {
  const cause = error instanceof Error ? error.cause : null;

  return [error, cause].some(
    (value) =>
      value !== null && typeof value === 'object' && 'code' in value && value.code === '23505',
  );
}

export async function isCollectionSlugAvailable(input: string): Promise<boolean> {
  const slug = collectionSlugSchema.safeParse(input);

  if (!slug.success) {
    return false;
  }

  return withDatabase(async (tx) => {
    const [available] = await tx
      .select({ id: profiles.id })
      .from(profiles)
      .where(
        and(
          eq(profiles.id, currentUserId),
          isNotNull(profiles.onboardingCompletedAt),
          notExists(
            tx
              .select({ id: collections.id })
              .from(collections)
              .where(and(eq(collections.ownerId, currentUserId), eq(collections.slug, slug.data))),
          ),
        ),
      )
      .limit(1);

    return available !== undefined;
  });
}

export async function createCollection(form: FormData): Promise<string> {
  const parsed = collectionSchema.safeParse(Object.fromEntries(form));

  if (!parsed.success) {
    return parsed.error.issues[0].message;
  }

  const { title, slug, description, visibility } = parsed.data;

  let username: string | undefined;

  try {
    username = await withDatabase(async (tx) => {
      const [owner] = await tx
        .select({
          id: profiles.id,
          username: profiles.username,
        })
        .from(profiles)
        .where(and(eq(profiles.id, currentUserId), isNotNull(profiles.onboardingCompletedAt)))
        .limit(1);

      if (owner === undefined) {
        return undefined;
      }

      await tx.execute(sql`
  INSERT INTO ${collections}
    (owner_id, title, slug, description, visibility)
  VALUES (
    ${owner.id},
    ${title},
    ${slug},
    ${description === '' ? null : description},
    ${visibility}
  )
`);
      return owner.username;
    });
  } catch (error) {
    return isUniqueViolation(error) ? ERRORS.unavailable : ERRORS.save;
  }

  if (username === undefined) {
    return ERRORS.unauthorized;
  }

  revalidatePath(`/${username}`);
  redirect(`/${username}/c/${slug}`);
}

export async function updateCollection(
  collectionId: string,
  previousSlug: string,
  form: FormData,
): Promise<string> {
  if (!collectionIdSchema.safeParse(collectionId).success) {
    return ERRORS.missing;
  }

  const parsed = collectionSchema.safeParse(Object.fromEntries(form));

  if (!parsed.success) {
    return parsed.error.issues[0].message;
  }

  const { title, slug, description, visibility } = parsed.data;

  let result: { error: string } | { username: string };

  try {
    result = await withDatabase(async (tx) => {
      const [current] = await tx
        .select({
          slug: collections.slug,
          username: profiles.username,
        })
        .from(collections)
        .innerJoin(profiles, eq(collections.ownerId, profiles.id))
        .where(
          and(
            eq(collections.id, collectionId),
            eq(collections.ownerId, currentUserId),
            isNotNull(profiles.onboardingCompletedAt),
          ),
        )
        .for('update', { of: collections });

      if (current === undefined) {
        return { error: ERRORS.missing };
      }

      if (current.slug !== previousSlug) {
        return { error: ERRORS.stale };
      }

      if (current.slug !== slug && form.get('confirmed') !== slug) {
        return { error: ERRORS.confirmChange };
      }

      const saved = await tx
        .update(collections)
        .set({
          title,
          slug,
          description: description === '' ? null : description,
          visibility,
        })
        .where(
          and(
            eq(collections.id, collectionId),
            eq(collections.ownerId, currentUserId),
            eq(collections.slug, previousSlug),
          ),
        )
        .returning({ id: collections.id });

      if (saved.length === 0) {
        return { error: ERRORS.stale };
      }

      return { username: current.username };
    });
  } catch (error) {
    return isUniqueViolation(error) ? ERRORS.unavailable : ERRORS.save;
  }

  if ('error' in result) {
    return result.error;
  }

  revalidatePath(`/${result.username}`);
  revalidatePath(`/${result.username}/c/${previousSlug}`);

  if (previousSlug !== slug) {
    revalidatePath(`/${result.username}/c/${slug}`);
  }

  redirect(`/${result.username}/c/${slug}`);
}

export async function deleteCollection(
  collectionId: string,
  confirmation: string,
): Promise<string> {
  if (!collectionIdSchema.safeParse(collectionId).success) {
    return ERRORS.missing;
  }

  let result: { error: string } | { username: string; slug: string };

  try {
    result = await withDatabase(async (tx) => {
      const [current] = await tx
        .select({
          slug: collections.slug,
          username: profiles.username,
        })
        .from(collections)
        .innerJoin(profiles, eq(collections.ownerId, profiles.id))
        .where(and(eq(collections.id, collectionId), eq(collections.ownerId, currentUserId)))
        .for('update', { of: collections });

      if (current === undefined) {
        return { error: ERRORS.missing };
      }

      if (confirmation !== current.slug) {
        return { error: ERRORS.confirmDelete };
      }

      const deleted = await tx
        .delete(collections)
        .where(and(eq(collections.id, collectionId), eq(collections.ownerId, currentUserId)))
        .returning({ id: collections.id });

      if (deleted.length === 0) {
        return { error: ERRORS.missing };
      }

      return current;
    });
  } catch {
    return ERRORS.delete;
  }

  if ('error' in result) {
    return result.error;
  }

  revalidatePath(`/${result.username}`);
  revalidatePath(`/${result.username}/c/${result.slug}`);

  redirect(`/${result.username}`);
}
