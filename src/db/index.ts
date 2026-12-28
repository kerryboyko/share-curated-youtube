import 'server-only';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { authClient } from '../server';
import * as schema from './schema';

export type DatabaseTransaction = Parameters<
  Parameters<ReturnType<typeof connect>['transaction']>[0]
>[0];
type Route = { username: string; slug: string };

function connect() {
  const url = process.env.DATABASE_URL;
  if (!url || new URL(url).username.split('.')[0] !== 'scy_app') {
    throw new Error('DATABASE_URL must use the restricted scy_app login');
  }
  return drizzle(postgres(url, { prepare: false, max: 2, idle_timeout: 20 }), { schema });
}

let db: ReturnType<typeof connect> | undefined;

// Pass route only on a direct collection request. Never accept an actor ID from a form.
export async function withDatabase<T>(
  run: (tx: DatabaseTransaction) => Promise<T>,
  route?: Route,
): Promise<T> {
  const auth = await authClient(true);
  const { data, error } = await auth.auth.getClaims();
  const actor = error ? '' : (data?.claims.sub ?? '');
  const path = route ? route.username + '/c/' + route.slug : '';
  db ??= connect();
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select set_config('scy.actor', ${actor}, true), set_config('scy.route', ${path}, true)`,
    );
    return run(tx);
  });
}
