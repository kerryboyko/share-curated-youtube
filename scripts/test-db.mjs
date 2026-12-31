import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import assert from 'node:assert/strict';

const db = new PGlite();
const a = '10000000-0000-4000-8000-000000000001';
const b = '10000000-0000-4000-8000-000000000002';
const exec = async (sql) => db.exec(sql);
const rows = async (sql) => (await db.query(sql)).rows;
const count = async (table, n) =>
  assert.equal((await rows('select * from curation.' + table)).length, n, table);
const denied = async (sql, code = '42501') => assert.rejects(exec(sql), { code });
await exec(`create role anon; create role authenticated; create schema auth;
 create table auth.users(id uuid primary key); insert into auth.users values ('${a}');`);
const orm = drizzle(db);
// Run twice to verify migration idempotency.
await migrate(orm, { migrationsFolder: './drizzle' });
await migrate(orm, { migrationsFolder: './drizzle' });
await exec(`insert into auth.users values ('${b}'); set role scy_app`);
await count('profiles', 2);
await denied("insert into curation.videos(youtube_id) values ('12345678901')");
await exec(`set scy.actor='${a}'; update curation.profiles set username='alice' where id='${a}'`);
await denied("update curation.profiles set username='auth'", '23514');
const add = (slug, scope) =>
  `insert into curation.collections(owner_id,title,slug${scope ? ',visibility' : ''}) values ('${a}','Title','${slug}'${scope ? ",'" + scope + "'" : ''})`;
await exec(add('mine'));
await exec(add('listed', 'public'));
await exec(add('link', 'unlisted'));
await denied(add('mine'), '23505');
const entry = (
  slug,
  video,
  p,
  start,
  end,
) => `insert into curation.collection_videos(collection_id,youtube_id,position,start_seconds,end_seconds)
select id,'${video}',${p},${start},${end} from curation.collections where slug='${slug}'`;
const v = 'abcdefghijk',
  w = 'ABCDEFGHIJK';
// Application accounts may insert video IDs but cannot supply metadata.
await denied(
  `insert into curation.videos(youtube_id,duration_seconds) values ('${v}',180)`,
  '42501',
);

await exec(`insert into curation.videos(youtube_id) values ('${v}'),('${w}')`);

// Populate fixture metadata using the privileged database role.
await exec(`reset role`);
await exec(`update curation.videos set duration_seconds=180 where youtube_id='${v}'`);
await exec(`set role scy_app`);
await exec(entry('listed', v, 0, null, null));
await exec(entry('mine', v, 0, 90, 180));
await exec(entry('link', v, 0, null, 90));
await denied(entry('mine', v, 2, null, null), '23505');
await denied(entry('mine', w, 0, null, null), '23505');
await exec(entry('mine', w, 1, 50, null));
await exec(
  "update curation.collection_videos set position=1-position where collection_id=(select id from curation.collections where slug='mine')",
);
for (const [start, end] of [
  [-1, 1],
  [null, 0],
  [20, 20],
  [90, 30],
  [180, null],
  [null, 181],
]) {
  await denied(
    `update curation.collection_videos set start_seconds=${start},end_seconds=${end} where youtube_id='${v}'`,
    '23514',
  );
}
await exec(`reset role`);
await denied(`update curation.videos set duration_seconds=40 where youtube_id='${w}'`, '23514');
await exec(`set role scy_app; set scy.actor=''`);
await count('collections', 1);
await count('videos', 1);
await count('collection_videos', 1);
await exec("begin; set local scy.route='alice/c/link'");
await count('collections', 2);
await count('collection_videos', 2);
await exec('commit');
await count('collections', 1);
await exec(`set scy.actor='${b}'; set scy.route='alice/c/mine'`);
await count('collections', 1);
await denied(add('stolen'));
assert.equal((await rows('delete from curation.collections returning id')).length, 0);
assert.equal(
  (await rows("update curation.collection_videos set commentary='bad' returning position")).length,
  0,
);
await exec(`insert into curation.collections(owner_id,title,slug) values ('${b}','Other','mine')`);
await exec(`insert into curation.videos(youtube_id) values ('${w}') on conflict do nothing`);
await exec(entry('mine', w, 0, null, null));
await count('videos', 2);
await exec(`reset role; delete from auth.users where id='${a}'`);
await count('collection_videos', 1);
await count('collections', 1);
await db.close();
console.log('Database checks passed');
