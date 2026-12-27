CREATE TABLE "curation"."username_history" (
	"username" text PRIMARY KEY NOT NULL,
	"profile_id" uuid,
	"claimed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "curation"."username_history" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "curation"."profiles" DROP CONSTRAINT "username_format";--> statement-breakpoint
ALTER TABLE "curation"."profiles" DROP CONSTRAINT "username_reserved";--> statement-breakpoint
ALTER TABLE "curation"."profiles" ADD COLUMN "onboarding_completed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "curation"."username_history" ADD CONSTRAINT "username_history_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "curation"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curation"."profiles" ADD CONSTRAINT "username_format" CHECK ("curation"."profiles"."username" ~ '^[a-z0-9][a-z0-9_-]{2,39}$');--> statement-breakpoint
ALTER TABLE "curation"."profiles" ADD CONSTRAINT "username_reserved" CHECK ("curation"."profiles"."username" not in ('admin','api','auth','login','logout','settings','about','signup','dashboard','edit','c','onboarding'));
--> statement-breakpoint
-- Existing names remain reserved. A deleted account leaves a permanent tombstone.
INSERT INTO curation.username_history(username, profile_id)
SELECT username, id FROM curation.profiles;
--> statement-breakpoint
CREATE FUNCTION curation.claim_handle() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO curation.username_history(username, profile_id)
  VALUES (NEW.username, NEW.id) ON CONFLICT (username) DO NOTHING;
  IF NOT EXISTS (SELECT FROM curation.username_history
                 WHERE username = NEW.username AND profile_id = NEW.id) THEN
    RAISE EXCEPTION 'Username unavailable' USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION curation.claim_handle() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER reserve_handle AFTER INSERT OR UPDATE OF username ON curation.profiles
FOR EACH ROW EXECUTE FUNCTION curation.claim_handle();
--> statement-breakpoint
CREATE FUNCTION curation.handle_available(candidate text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT curation.actor() IS NOT NULL AND NOT EXISTS (
   SELECT FROM curation.username_history
   WHERE username = candidate AND profile_id IS DISTINCT FROM curation.actor()
 )
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION curation.handle_available(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION curation.handle_available(text) TO scy_app;
--> statement-breakpoint
GRANT UPDATE(onboarding_completed_at) ON curation.profiles TO scy_app;
