-- Atomically claim responsibility for refreshing an existing video's metadata.
-- Only a curator who owns a collection containing the video may claim it.

CREATE FUNCTION curation.claim_metadata_refresh(
  p_youtube_id text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  claimed_at timestamptz;
BEGIN
  UPDATE curation.videos AS v
  SET metadata_checked_at = clock_timestamp()
  WHERE v.youtube_id = p_youtube_id
    AND EXISTS (
      SELECT 1
      FROM curation.collection_videos AS cv
      INNER JOIN curation.collections AS c
        ON c.id = cv.collection_id
      WHERE cv.youtube_id = v.youtube_id
        AND c.owner_id = curation.actor()
    )
    AND (
      v.metadata_fetched_at IS NULL
      OR v.metadata_fetched_at <= now() - interval '24 hours'
    )
    AND (
      v.metadata_checked_at IS NULL
      OR v.metadata_checked_at <= now() - interval '1 hour'
    )
  RETURNING v.metadata_checked_at INTO claimed_at;

  RETURN claimed_at::text;
END;
$$;

--> statement-breakpoint

REVOKE ALL ON FUNCTION curation.claim_metadata_refresh(text)
FROM PUBLIC;

--> statement-breakpoint

GRANT EXECUTE ON FUNCTION curation.claim_metadata_refresh(text)
TO scy_app;

--> statement-breakpoint

-- Save metadata only when the caller still owns a collection containing
-- the video and the supplied refresh claim remains current.

CREATE FUNCTION curation.save_video_metadata(
  p_youtube_id text,
  p_claim text,
  p_title text,
  p_channel_name text,
  p_thumbnail_url text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_title IS NULL OR btrim(p_title) = '' THEN
    RETURN false;
  END IF;

  IF p_channel_name IS NULL OR btrim(p_channel_name) = '' THEN
    RETURN false;
  END IF;

  UPDATE curation.videos AS v
  SET
    title = p_title,
    channel_name = p_channel_name,
    thumbnail_url = p_thumbnail_url,
    metadata_fetched_at = clock_timestamp()
  WHERE v.youtube_id = p_youtube_id
    AND v.metadata_checked_at = p_claim::timestamptz
    AND v.metadata_checked_at > now() - interval '1 hour'
    AND (
      v.metadata_fetched_at IS NULL
      OR v.metadata_fetched_at < v.metadata_checked_at
    )
    AND EXISTS (
      SELECT 1
      FROM curation.collection_videos AS cv
      INNER JOIN curation.collections AS c
        ON c.id = cv.collection_id
      WHERE cv.youtube_id = v.youtube_id
        AND c.owner_id = curation.actor()
    );

  RETURN FOUND;
END;
$$;

--> statement-breakpoint

REVOKE ALL ON FUNCTION curation.save_video_metadata(
  text, text, text, text, text
) FROM PUBLIC;

--> statement-breakpoint

GRANT EXECUTE ON FUNCTION curation.save_video_metadata(
  text, text, text, text, text
) TO scy_app;