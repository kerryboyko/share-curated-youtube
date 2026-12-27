import 'server-only';

import { eq, sql } from 'drizzle-orm';
import { withDatabase } from '../db';
import { profiles } from '../db/schema';

export const currentUserId = sql<string>`curation.actor()`;

export async function getCurrentUserProfile() {
  return withDatabase(async (tx) => {
    const [profile] = await tx
      .select()
      .from(profiles)
      .where(eq(profiles.id, currentUserId))
      .limit(1);

    return profile;
  });
}
