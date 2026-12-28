import { PGlite } from '@electric-sql/pglite';
import { sql, type SQL } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, beforeEach, vi } from 'vitest';

interface CollectionRoute {
  username: string;
  slug: string;
}

type TransactionCallback = (tx: Transaction) => Promise<unknown>;

type WithDatabase = (run: TransactionCallback, route?: CollectionRoute) => Promise<unknown>;

export const db = new PGlite(); // we export this so that we can add it to different tests.
const orm = drizzle(db);

export const alice = '10000000-0000-4000-8000-000000000001';
export const bob = '10000000-0000-4000-8000-000000000002';

let actor = alice;

export function signInAs(id: string) {
  actor = id;
}

beforeAll(async () => {
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);
  `);

  await migrate(orm, { migrationsFolder: './drizzle' });
}, 30000);

beforeEach(async () => {
  actor = alice;

  await db.exec(`
    TRUNCATE auth.users, curation.videos CASCADE;
    
    INSERT INTO auth.users VALUES ('${alice}'), ('${bob}');

    UPDATE curation.profiles
    SET username = 'alice', onboarding_completed_at = now()
    WHERE id = '${alice}';

    UPDATE curation.profiles
    SET username = 'bob'
    WHERE id = '${bob}';
  `);
});

afterAll(async () => {
  await db.close();
});

type Transaction = Pick<typeof orm, 'select' | 'insert' | 'update' | 'delete'> & {
  execute: (query: SQL) => Promise<unknown[]>;
};

export const withDatabase = vi.fn<WithDatabase>(async (run, route) => {
  const path = route === undefined ? '' : `${route.username}/c/${route.slug}`;

  return orm.transaction(async (tx) => {
    await tx.execute(sql`set local role scy_app`);

    await tx.execute(
      sql`select set_config('scy.actor', ${actor}, true), set_config('scy.route', ${path}, true)`,
    );

    return run({
      select: tx.select.bind(tx),
      insert: tx.insert.bind(tx),
      update: tx.update.bind(tx),
      delete: tx.delete.bind(tx),
      execute: async (query) => (await tx.execute(query)).rows,
    });
  });
});

export async function suppressCollectionMutation(
  operation: 'UPDATE' | 'DELETE',
  run: () => Promise<void>,
): Promise<void> {
  await db.exec(`
    CREATE FUNCTION curation.suppress_collection_mutation()
    RETURNS trigger
    LANGUAGE plpgsql
    AS $$
    BEGIN
      RETURN NULL;
    END;
    $$;

    CREATE TRIGGER suppress_collection_mutation
    BEFORE ${operation} ON curation.collections
    FOR EACH ROW
    EXECUTE FUNCTION curation.suppress_collection_mutation();
  `);

  try {
    await run();
  } finally {
    await db.exec(`
      DROP TRIGGER suppress_collection_mutation ON curation.collections;
      DROP FUNCTION curation.suppress_collection_mutation();
    `);
  }
}
