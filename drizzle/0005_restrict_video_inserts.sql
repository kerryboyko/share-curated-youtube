-- Video metadata is managed exclusively through the metadata functions.
-- The application may directly insert only the YouTube video ID.

REVOKE INSERT (
  title,
  channel_name,
  thumbnail_url,
  duration_seconds
) ON curation.videos FROM scy_app;