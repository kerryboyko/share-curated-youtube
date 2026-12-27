CREATE SCHEMA "curation";
--> statement-breakpoint
CREATE TYPE "curation"."visibility" AS ENUM('public', 'unlisted', 'private');--> statement-breakpoint
CREATE TABLE "curation"."collection_videos" (
	"collection_id" uuid NOT NULL,
	"youtube_id" text NOT NULL,
	"commentary" text,
	"position" integer NOT NULL,
	"start_seconds" integer,
	"end_seconds" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "collection_videos_collection_id_youtube_id_pk" PRIMARY KEY("collection_id","youtube_id"),
	CONSTRAINT "position_nonnegative" CHECK ("curation"."collection_videos"."position" >= 0),
	CONSTRAINT "start_nonnegative" CHECK ("curation"."collection_videos"."start_seconds" >= 0),
	CONSTRAINT "end_positive" CHECK ("curation"."collection_videos"."end_seconds" > 0),
	CONSTRAINT "range_order" CHECK ("curation"."collection_videos"."end_seconds" > "curation"."collection_videos"."start_seconds")
);
--> statement-breakpoint
ALTER TABLE "curation"."collection_videos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "curation"."collections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"title" text NOT NULL,
	"slug" text NOT NULL,
	"description" text,
	"visibility" "curation"."visibility" DEFAULT 'private' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "owner_slug" UNIQUE("owner_id","slug"),
	CONSTRAINT "title_present" CHECK (length(btrim("curation"."collections"."title")) > 0),
	CONSTRAINT "slug_format" CHECK (length("curation"."collections"."slug") <= 100 and "curation"."collections"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);
--> statement-breakpoint
ALTER TABLE "curation"."collections" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "curation"."profiles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"display_name" text,
	"bio" text,
	"avatar_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "profiles_username_unique" UNIQUE("username"),
	CONSTRAINT "username_format" CHECK ("curation"."profiles"."username" ~ '^[a-z0-9][a-z0-9_-]{0,39}$'),
	CONSTRAINT "username_reserved" CHECK ("curation"."profiles"."username" not in ('admin','api','auth','login','logout','settings','about','signup','dashboard','edit','c'))
);
--> statement-breakpoint
ALTER TABLE "curation"."profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "curation"."videos" (
	"youtube_id" text PRIMARY KEY NOT NULL,
	"title" text,
	"channel_name" text,
	"thumbnail_url" text,
	"duration_seconds" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "video_id_format" CHECK ("curation"."videos"."youtube_id" ~ '^[A-Za-z0-9_-]{11}$'),
	CONSTRAINT "positive_duration" CHECK ("curation"."videos"."duration_seconds" > 0)
);
--> statement-breakpoint
ALTER TABLE "curation"."videos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "curation"."collection_videos" ADD CONSTRAINT "collection_videos_collection_id_collections_id_fk" FOREIGN KEY ("collection_id") REFERENCES "curation"."collections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curation"."collection_videos" ADD CONSTRAINT "collection_videos_youtube_id_videos_youtube_id_fk" FOREIGN KEY ("youtube_id") REFERENCES "curation"."videos"("youtube_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curation"."collections" ADD CONSTRAINT "collections_owner_id_profiles_id_fk" FOREIGN KEY ("owner_id") REFERENCES "curation"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curation"."profiles" ADD CONSTRAINT "profiles_id_users_id_fk" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "video_membership" ON "curation"."collection_videos" USING btree ("youtube_id");