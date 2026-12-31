'use client';

import {
  type ChangeEventHandler,
  type SubmitEventHandler,
  useCallback,
  useState,
  useTransition,
} from 'react';
import { MarkdownEditor } from '@/components/Markdown/Editor';
import { formatTimestamp } from '@/utils/timestamp';
import { parseYoutubeVideo } from '@/utils/youtube';
import { addVideoToCollection } from './actions';
import { addVideoSchema } from './validation';
import styles from './editor.module.scss';

interface VideoEditorProps {
  collectionId: string;
  collectionTitle: string;
  username: string;
  slug: string;
}

interface TimestampFields {
  start: string;
  end: string;
}

interface TimestampOverrides {
  start: string | null;
  end: string | null;
}

function formatOptionalTimestamp(seconds: number | null): string {
  return seconds === null ? '' : formatTimestamp(seconds);
}

function useVideoEditor(collectionId: string) {
  const [url, setUrl] = useState('');
  const [videoId, setVideoId] = useState<string | null>(null);
  const [commentary, setCommentary] = useState('');
  const [error, setError] = useState('');
  const [busy, startTransition] = useTransition();

  // Why timestamps AND overrides?
  // null   — Use the timestamp extracted from the URL.
  // ''     — The curator explicitly cleared the timestamp.
  // '2:30' — The curator explicitly supplied a timestamp.
  //
  // Nullish coalescing preserves this distinction:
  // null   ?? '2:30' -> '2:30'
  // ''     ?? '2:30' -> ''
  // '2:30' ?? '3:30' -> '2:30'
  // Overrides persist until the curator selects a different video.

  const [timestamps, setTimestamps] = useState<TimestampFields>({
    start: '',
    end: '',
  });

  const [overrides, setOverrides] = useState<TimestampOverrides>({
    start: null,
    end: null,
  });

  const startSeconds = overrides.start ?? timestamps.start;
  const endSeconds = overrides.end ?? timestamps.end;

  const handleUrlChange = useCallback<ChangeEventHandler<HTMLInputElement>>(
    (event) => {
      const value = event.target.value;
      const video = parseYoutubeVideo(value);

      setUrl(value);
      setError('');

      if (video === null) {
        return;
      }

      if (video.videoId !== videoId) {
        setOverrides({ start: null, end: null });
        setVideoId(video.videoId);
      }

      setTimestamps({
        start: formatOptionalTimestamp(video.startSeconds),
        end: formatOptionalTimestamp(video.endSeconds),
      });
    },
    [videoId],
  );

  const handleStartChange = useCallback<ChangeEventHandler<HTMLInputElement>>((event) => {
    const value = event.target.value;

    setOverrides((previous) => ({
      ...previous,
      start: value,
    }));

    setError('');
  }, []);

  const handleEndChange = useCallback<ChangeEventHandler<HTMLInputElement>>((event) => {
    const value = event.target.value;

    setOverrides((previous) => ({
      ...previous,
      end: value,
    }));

    setError('');
  }, []);

  const handleCommentaryChange = useCallback((value: string) => {
    setCommentary(value);
    setError('');
  }, []);

  const handleSubmit = useCallback<SubmitEventHandler<HTMLFormElement>>(
    (event) => {
      event.preventDefault();

      if (busy) {
        return;
      }

      const data = new FormData(event.currentTarget);
      const parsed = addVideoSchema.safeParse(Object.fromEntries(data));

      if (!parsed.success) {
        setError(parsed.error.issues[0].message);
        return;
      }

      setError('');

      startTransition(async () => {
        setError(await addVideoToCollection(collectionId, data));
      });
    },
    [busy, collectionId],
  );

  return {
    url,
    commentary,
    startSeconds,
    endSeconds,
    error,
    busy,
    handleUrlChange,
    handleStartChange,
    handleEndChange,
    handleCommentaryChange,
    handleSubmit,
  };
}

export function VideoEditor({ collectionId, collectionTitle, username, slug }: VideoEditorProps) {
  const {
    url,
    commentary,
    startSeconds,
    endSeconds,
    error,
    busy,
    handleUrlChange,
    handleStartChange,
    handleEndChange,
    handleCommentaryChange,
    handleSubmit,
  } = useVideoEditor(collectionId);

  return (
    <>
      <h1>Add a video</h1>

      <p>
        Adding to <strong>{collectionTitle}</strong>
      </p>

      <form className={styles.form} onSubmit={handleSubmit}>
        <label>
          YouTube URL or video ID
          <input
            name="youtubeId"
            required
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={url}
            onChange={handleUrlChange}
            disabled={busy}
          />
        </label>

        <fieldset className={styles.timestamps} disabled={busy}>
          <legend>Timestamp range (optional)</legend>

          <label>
            Start time
            <input
              name="startSeconds"
              placeholder="00:00"
              autoComplete="off"
              value={startSeconds}
              onChange={handleStartChange}
              aria-describedby="timestamp-help"
            />
          </label>

          <label>
            End time
            <input
              name="endSeconds"
              placeholder="End of video"
              autoComplete="off"
              value={endSeconds}
              onChange={handleEndChange}
              aria-describedby="timestamp-help"
            />
          </label>

          <small id="timestamp-help">
            Enter seconds, MM:SS or HH:MM:SS. Leave both fields empty to play the entire video.
          </small>
        </fieldset>

        <MarkdownEditor
          name="commentary"
          label="Commentary (optional)"
          value={commentary}
          onChange={handleCommentaryChange}
        />

        {error !== '' ? <p role="alert">{error}</p> : null}

        <button disabled={busy || url.trim() === ''}>{busy ? 'Adding…' : 'Add video'}</button>

        <a href={`/${username}/c/${slug}`}>Cancel</a>
      </form>
    </>
  );
}
