import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { readMigrationFiles } from 'drizzle-orm/migrator';

const db = new PGlite();
const a = '10000000-0000-4000-8000-000000000001';
const b = '10000000-0000-4000-8000-000000000002';
const migrations = readMigrationFiles({ migrationsFolder: './drizzle' });
const apply = async (migration) =>
  db.transaction(async (tx) => {
    for (const statement of migration.sql) {
      // oxlint-disable-next-line no-await-in-loop -- Statements depend on the preceding DDL.
      await tx.exec(statement);
    }
  });
const rename = (name) =>
  db.query(
    'update curation.profiles set username=$1 where id=curation.actor() returning username',
    [name],
  );
const can = async (name) =>
  (await db.query('select curation.handle_available($1) as ok', [name])).rows[0].ok;
await db.exec(
  'create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key)',
);
await apply(migrations[0]);
await apply(migrations[1]);
await db.exec(`insert into auth.users values ('${a}'); update curation.profiles set username='alice';
insert into curation.collections(owner_id,title,slug) values ('${a}','Demo','demo')`);
await apply(migrations[2]);
await db.exec(`insert into auth.users values ('${b}'); set role scy_app; set scy.actor='${a}'`);
await db.exec(
  "update curation.profiles set display_name='Alice', onboarding_completed_at=now() where id=curation.actor()",
);
await rename('alice2');
assert.equal(await can('alice'), true);
await db.exec(`set scy.actor='${b}'`);
assert.equal(await can('alice'), false);
await assert.rejects(rename('alice'), { code: '23505' });
await assert.rejects(rename('alice2'), { code: '23505' });
await assert.rejects(rename('onboarding'), { code: '23514' });
await assert.rejects(db.exec('select * from curation.username_history'), { code: '42501' });
await db.exec(`set scy.actor='${a}'`);
assert.equal((await rename('alice')).rows[0].username, 'alice');
assert.equal((await db.query('select owner_id from curation.collections')).rows[0].owner_id, a);
await db.exec(
  `reset role; delete from auth.users where id='${a}'; set role scy_app; set scy.actor='${b}'`,
);
await assert.rejects(rename('alice2'), { code: '23505' });
await assert.rejects(rename('alice'), { code: '23505' });
await db.close();
process.stdout.write('Username history checks passed\n');
