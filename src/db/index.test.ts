import { PGlite } from '@electric-sql/pglite';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { withDatabase as withDatabaseType } from './index';

const db = new PGlite();
const orm = drizzle(db);

const url = 'postgresql://scy_app.project@example.invalid:6543/postgres';
const alice = '10000000-0000-4000-8000-000000000001';
const route = { username: 'alice', slug: 'cinema' };

type Claims = {
  data: { claims: { sub?: string } } | null;
  error: Error | null;
};

const getClaims = vi.fn<() => Promise<Claims>>();
const connect = vi.fn<(url: string, options: Record<string, unknown>) => void>();

vi.mock('server-only', () => ({}));

vi.mock('../server', () => ({
  authClient: async () => ({ auth: { getClaims } }),
}));

vi.mock('postgres', () => ({
  default: connect,
}));

vi.mock('drizzle-orm/postgres-js', () => ({
  drizzle: () => orm,
}));

let withDatabase: typeof withDatabaseType;

/* 

# Why the dynamic import? 

Because production code contains module-level state. 

Once one test successfully establishes a connection, subsequent tests could bypass connect() entirely,
and vi.resetAllMocks() alone wouldn't reset that variable. 

*/

type Transaction = Parameters<Parameters<typeof withDatabase>[0]>[0];

beforeAll(async () => {
  /* 
  # Why create a "probe" table?

  We don't need our application schema to test transaction behavior. 
  A single disposable table is sufficient to verify that a failed transaction 
  actually rolls back it's changes. It also keeps the suite independent of our migrations.
  */
  await db.exec('CREATE TABLE probe (id integer)');
}, 30000);

beforeEach(async () => {
  vi.resetModules();
  vi.resetAllMocks();

  vi.stubEnv('DATABASE_URL', url);

  getClaims.mockResolvedValue({
    data: { claims: { sub: alice } },
    error: null,
  });
  /* See "# Why the dynamic import?" above. */
  ({ withDatabase } = await import('./index'));
});

afterEach(() => {
  vi.unstubAllEnvs();
});

afterAll(async () => {
  await db.close();
});

async function readContext(tx: Transaction) {
  const [context] = await tx
    .select({
      actor: sql<string>`current_setting('scy.actor')`,
      route: sql<string>`current_setting('scy.route')`,
    })
    .from(sql`(values (1)) as probe_row(id)`);

  return context;
}

async function expectContextCleared() {
  const result = await db.query(`
    SELECT
      nullif(current_setting('scy.actor', true), '') AS actor,
      nullif(current_setting('scy.route', true), '') AS route
  `);

  expect(result.rows).toEqual([{ actor: null, route: null }]);
}

it.each([undefined, '', 'postgresql://postgres.project@example.invalid/postgres'])(
  'rejects missing or privileged connection settings (%s)',
  async (value) => {
    vi.stubEnv('DATABASE_URL', value);

    await expect(withDatabase(readContext)).rejects.toThrow(
      'DATABASE_URL must use the restricted scy_app login',
    );

    expect(connect).not.toHaveBeenCalled();
  },
);

it('sets the actor and route for the transaction and clears them after commit', async () => {
  await expect(withDatabase(readContext, route)).resolves.toEqual({
    actor: alice,
    route: 'alice/c/cinema',
  });

  expect(connect).toHaveBeenCalledExactlyOnceWith(url, {
    prepare: false,
    max: 2,
    idle_timeout: 20,
  });

  await expectContextCleared();
});

it('reuses the connection but checks authentication on every request', async () => {
  await withDatabase(readContext, route);

  getClaims.mockResolvedValueOnce({
    data: null,
    error: null,
  });

  await expect(withDatabase(readContext)).resolves.toEqual({
    actor: '',
    route: '',
  });

  expect(connect).toHaveBeenCalledTimes(1);
  expect(getClaims).toHaveBeenCalledTimes(2);
});

it('ignores claims when authentication reports an error', async () => {
  getClaims.mockResolvedValueOnce({
    data: { claims: { sub: alice } },
    error: new Error('Invalid token'),
  });

  await expect(withDatabase(readContext, route)).resolves.toEqual({
    actor: '',
    route: 'alice/c/cinema',
  });
});

it('does not open a connection if authentication throws', async () => {
  const failure = new Error('Auth offline');

  getClaims.mockRejectedValueOnce(failure);

  await expect(withDatabase(readContext)).rejects.toBe(failure);

  expect(connect).not.toHaveBeenCalled();
});

it('rolls back writes, clears the context and propagates the original error', async () => {
  const failure = new Error('Save failed');

  await expect(
    withDatabase(async (tx) => {
      await tx.execute(sql`insert into probe values (1)`);
      throw failure;
    }, route),
  ).rejects.toBe(failure);

  expect((await db.query('select * from probe')).rows).toEqual([]);

  await expectContextCleared();
});
