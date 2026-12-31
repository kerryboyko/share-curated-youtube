import { sql } from 'drizzle-orm';
import {
  pgSchema,
  uuid,
  text,
  integer,
  timestamp,
  check,
  primaryKey,
  unique,
  index,
} from 'drizzle-orm/pg-core';
import { authUsers } from 'drizzle-orm/supabase';

export const curation = pgSchema('curation');
export const visibility = curation.enum('visibility', ['public', 'unlisted', 'private']);
const dates = () => ({
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const profiles = curation
  .table(
    'profiles',
    {
      id: uuid('id')
        .primaryKey()
        .references(() => authUsers.id, { onDelete: 'cascade' }),
      username: text('username').notNull().unique(),
      onboardingCompletedAt: timestamp('onboarding_completed_at', { withTimezone: true }),
      displayName: text('display_name'),
      bio: text('bio'),
      avatarUrl: text('avatar_url'),
      ...dates(),
    },
    (t) => [
      check('username_format', sql`${t.username} ~ '^[a-z0-9][a-z0-9_-]{2,39}$'`),
      check(
        'username_reserved',
        sql`${t.username} not in ('admin','api','auth','login','logout','settings','about','signup','dashboard','edit','c','onboarding')`,
      ),
    ],
  )
  .enableRLS();

export const collectionWriteColumns = () => ({
  ownerId: uuid('owner_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  slug: text('slug').notNull(),
  description: text('description'),
  visibility: visibility('visibility').notNull().default('private'),
});

export const collections = curation
  .table(
    'collections',
    {
      id: uuid('id').defaultRandom().primaryKey(),
      ...collectionWriteColumns(),
      ...dates(),
    },
    (t) => [
      unique('owner_slug').on(t.ownerId, t.slug),
      check('title_present', sql`length(btrim(${t.title})) > 0`),
      check(
        'slug_format',
        sql`length(${t.slug}) <= 100 and ${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`,
      ),
    ],
  )
  .enableRLS();

export function videoWriteColumns() {
  return {
    youtubeId: text('youtube_id').primaryKey(),
  };
}

export const videos = curation
  .table(
    'videos',
    {
      ...videoWriteColumns(),
      title: text('title'),
      channelName: text('channel_name'),
      thumbnailUrl: text('thumbnail_url'),
      durationSeconds: integer('duration_seconds'),
      metadataFetchedAt: timestamp('metadata_fetched_at', { withTimezone: true }),
      metadataCheckedAt: timestamp('metadata_checked_at', { withTimezone: true }),
      ...dates(),
    },
    (t) => [
      check('video_id_format', sql`${t.youtubeId} ~ '^[A-Za-z0-9_-]{11}$'`),
      check('positive_duration', sql`${t.durationSeconds} > 0`),
    ],
  )
  .enableRLS();

export function collectionVideoWriteColumns() {
  return {
    collectionId: uuid('collection_id')
      .notNull()
      .references(() => collections.id, { onDelete: 'cascade' }),
    youtubeId: text('youtube_id')
      .notNull()
      .references(() => videos.youtubeId),
    commentary: text('commentary'),
    position: integer('position').notNull(),
    startSeconds: integer('start_seconds'),
    endSeconds: integer('end_seconds'),
  };
}

export const collectionVideos = curation
  .table(
    'collection_videos',
    {
      ...collectionVideoWriteColumns(),
      ...dates(),
    },
    (t) => [
      primaryKey({ columns: [t.collectionId, t.youtubeId] }),
      index('video_membership').on(t.youtubeId),
      check('position_nonnegative', sql`${t.position} >= 0`),
      check('start_nonnegative', sql`${t.startSeconds} >= 0`),
      check('end_positive', sql`${t.endSeconds} > 0`),
      check('range_order', sql`${t.endSeconds} > ${t.startSeconds}`),
    ],
  )
  .enableRLS();

export const usernameHistory = curation
  .table('username_history', {
    username: text('username').primaryKey(),
    profileId: uuid('profile_id').references(() => profiles.id, { onDelete: 'set null' }),
    claimedAt: timestamp('claimed_at', { withTimezone: true }).defaultNow().notNull(),
  })
  .enableRLS();
