-- Dedicated application login. Set a password separately, never in source control.
CREATE ROLE scy_app LOGIN NOBYPASSRLS;
--> statement-breakpoint
REVOKE ALL ON SCHEMA curation FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT USAGE ON SCHEMA curation TO scy_app;
--> statement-breakpoint
GRANT SELECT ON ALL TABLES IN SCHEMA curation TO scy_app;
--> statement-breakpoint
GRANT UPDATE (username, display_name, bio, avatar_url) ON curation.profiles TO scy_app;
--> statement-breakpoint
GRANT INSERT (owner_id, title, slug, description, visibility),
  UPDATE (title, slug, description, visibility), DELETE ON curation.collections TO scy_app;
--> statement-breakpoint
GRANT INSERT (youtube_id, title, channel_name, thumbnail_url, duration_seconds)
  ON curation.videos TO scy_app;
--> statement-breakpoint
GRANT INSERT (collection_id, youtube_id, commentary, position, start_seconds, end_seconds),
  UPDATE (commentary, position, start_seconds, end_seconds), DELETE
  ON curation.collection_videos TO scy_app;
--> statement-breakpoint
ALTER TABLE curation.collection_videos ADD CONSTRAINT unique_position
  UNIQUE (collection_id, position) DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
CREATE FUNCTION curation.actor() RETURNS uuid LANGUAGE sql STABLE
  SET search_path = '' AS $$
  SELECT nullif(current_setting('scy.actor', true), '')::uuid
$$;
--> statement-breakpoint
CREATE POLICY read_profiles ON curation.profiles FOR SELECT TO scy_app USING (true);
--> statement-breakpoint
CREATE POLICY edit_self ON curation.profiles FOR UPDATE TO scy_app
  USING (id = curation.actor()) WITH CHECK (id = curation.actor());
--> statement-breakpoint
CREATE POLICY own_collections ON curation.collections FOR ALL TO scy_app
  USING (owner_id = curation.actor()) WITH CHECK (owner_id = curation.actor());
--> statement-breakpoint
CREATE POLICY shared ON curation.collections FOR SELECT TO scy_app USING (
  visibility = 'public' OR (visibility = 'unlisted' AND
    (SELECT username FROM curation.profiles WHERE id = owner_id)
    || '/c/' || slug = current_setting('scy.route', true))
);
--> statement-breakpoint
CREATE POLICY read_entries ON curation.collection_videos FOR SELECT TO scy_app
  USING (EXISTS (SELECT FROM curation.collections WHERE id = collection_id));
--> statement-breakpoint
CREATE POLICY manage_entries ON curation.collection_videos FOR ALL TO scy_app
  USING (EXISTS (SELECT FROM curation.collections WHERE id = collection_id AND owner_id = curation.actor()))
  WITH CHECK (EXISTS (SELECT FROM curation.collections WHERE id = collection_id AND owner_id = curation.actor()));
--> statement-breakpoint
CREATE POLICY read_metadata ON curation.videos FOR SELECT TO scy_app USING (
  EXISTS (SELECT FROM curation.collection_videos e WHERE e.youtube_id = videos.youtube_id)
);
--> statement-breakpoint
CREATE POLICY add_metadata ON curation.videos FOR INSERT TO scy_app
  WITH CHECK (EXISTS (SELECT FROM curation.profiles WHERE id = curation.actor()));
--> statement-breakpoint
-- No email or provider metadata is published. Give each new account a random handle.
CREATE FUNCTION curation.create_profile() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO curation.profiles(id, username)
    VALUES (NEW.id, 'user-' || replace(gen_random_uuid()::text, '-', ''))
    ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION curation.create_profile() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER scy_profile AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION curation.create_profile();
--> statement-breakpoint
INSERT INTO curation.profiles(id, username)
  SELECT id, 'user-' || replace(gen_random_uuid()::text, '-', '') FROM auth.users
  ON CONFLICT (id) DO NOTHING;
--> statement-breakpoint
CREATE FUNCTION curation.touch_row() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END $$;
--> statement-breakpoint
DO $$
DECLARE tab text;
BEGIN
  FOREACH tab IN ARRAY ARRAY['profiles','collections','videos','collection_videos'] LOOP
    EXECUTE format('CREATE TRIGGER touch BEFORE UPDATE ON curation.%I FOR EACH ROW EXECUTE FUNCTION curation.touch_row()', tab);
  END LOOP;
END $$;
--> statement-breakpoint
-- A shared video may be hidden until its first membership is written.
CREATE FUNCTION curation.validate_clip() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = '' AS $$
DECLARE duration integer;
BEGIN
  SELECT duration_seconds INTO duration FROM curation.videos WHERE youtube_id = NEW.youtube_id FOR SHARE;
  IF NEW.start_seconds >= duration OR NEW.end_seconds > duration THEN
    RAISE EXCEPTION 'Clip outside video duration' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION curation.validate_clip() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER validate_clip BEFORE INSERT OR UPDATE OF start_seconds, end_seconds
  ON curation.collection_videos FOR EACH ROW EXECUTE FUNCTION curation.validate_clip();
--> statement-breakpoint
CREATE FUNCTION curation.validate_duration() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT FROM curation.collection_videos WHERE youtube_id = NEW.youtube_id AND
    (start_seconds >= NEW.duration_seconds OR end_seconds > NEW.duration_seconds)) THEN
    RAISE EXCEPTION 'Duration conflicts with existing clip' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER validate_duration BEFORE UPDATE OF duration_seconds ON curation.videos
  FOR EACH ROW EXECUTE FUNCTION curation.validate_duration();
