'use server';
import { and, eq, sql } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { withDatabase } from '../db';
import { profiles } from '../db/schema';
import { usernameSchema, profileSchema } from './validation';
import { currentUserId } from './queries';

const ERRORS = {
  unavailable: 'That username is unavailable.',
  stale: 'Profile changed or session expired. Reload the page.',
};

export async function isUsernameAvailable(input: string): Promise<boolean> {
  const name = usernameSchema.safeParse(input);
  if (!name.success) {
    return false;
  }
  return withDatabase(async (tx) => {
    const [row] = await tx.execute<{ ok: boolean }>(
      sql`select curation.handle_available(${name.data}) as ok`,
    );
    return row.ok;
  });
}

export async function saveProfile(previous: string, form: FormData): Promise<string> {
  const parsed = profileSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    return parsed.error.issues[0].message;
  }
  const { username, displayName, bio } = parsed.data;

  let error: string | null;
  try {
    error = await withDatabase(async (tx) => {
      // get the current user as "current"
      const [current] = await tx
        .select()
        .from(profiles)
        .where(eq(profiles.id, currentUserId))
        .for('update');
      // If the user isn't logged in, this is stale/wrong data.
      if (current === undefined || current.username !== previous) {
        return ERRORS.stale;
      }
      if (
        current.onboardingCompletedAt !== null &&
        current.username !== username &&
        form.get('confirmed') !== username
      ) {
        return 'Confirm the change to your public URLs.';
      }
      const saved = await tx
        .update(profiles)
        .set({
          username,
          displayName,
          bio: bio === '' ? null : bio,
          onboardingCompletedAt: sql`coalesce(${profiles.onboardingCompletedAt},now())`,
        })
        .where(and(eq(profiles.id, currentUserId), eq(profiles.username, previous)))
        .returning({ id: profiles.id });
      return saved.length > 0 ? null : ERRORS.stale;
    });
  } catch (e) {
    const cause = e instanceof Error ? e.cause : null;
    if ([e, cause].some((x) => x && typeof x === 'object' && 'code' in x && x.code === '23505')) {
      return ERRORS.unavailable;
    }
    return 'Could not save your profile. Please try again.';
  }
  if (error !== null) {
    return error;
  }
  revalidatePath('/', 'layout');
  redirect('/' + username);
}
