/* TODO: REFACTOR: We'll adopt the PascalCase convention for new components without refactoring the existing ones for now
   but PascalCase refactoring is a refactor target */

import { Renderer } from '@/components/Markdown/Renderer';
import { formatTimestamp } from '@/utils/timestamp';
import { buildYoutubeUrl } from '@/utils/youtube';
import { getMetadataCacheStatus } from '@/youtube/cache';
import type { CollectionVideo } from '../queries';

interface VideoListProps {
  videos: CollectionVideo[];
}

function getTimestampLabel(startSeconds: number | null, endSeconds: number | null): string | null {
  if (startSeconds !== null && endSeconds !== null) {
    return `Suggested segment: ${formatTimestamp(startSeconds)}–${formatTimestamp(endSeconds)}`;
  }

  if (startSeconds !== null) {
    return `Starts at ${formatTimestamp(startSeconds)}`;
  }

  if (endSeconds !== null) {
    return `Watch until ${formatTimestamp(endSeconds)}`;
  }

  return null;
}

function VideoEntry({ video }: { video: CollectionVideo }) {
  const cacheStatus = getMetadataCacheStatus(video.metadataFetchedAt);
  const hasMetadata = cacheStatus === 'fresh' || cacheStatus === 'stale';

  const fallbackTitle = `YouTube video ${video.youtubeId}`;
  const title = hasMetadata ? (video.title ?? fallbackTitle) : fallbackTitle;
  const channelName = hasMetadata ? video.channelName : null;

  const timestampLabel = getTimestampLabel(video.startSeconds, video.endSeconds);
  const youtubeUrl = buildYoutubeUrl(video.youtubeId, video.startSeconds);

  return (
    <article>
      <header>
        <h3>{title}</h3>

        {channelName !== null ? <p>{channelName}</p> : null}
      </header>

      {timestampLabel !== null ? <p>{timestampLabel}</p> : null}

      <a
        href={youtubeUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Watch ${title} on YouTube`}
      >
        Watch on YouTube ↗
      </a>

      {video.commentary !== null ? <Renderer markdown={video.commentary} /> : null}
    </article>
  );
}

export function VideoList({ videos }: VideoListProps) {
  return (
    <ol>
      {videos.map((video) => (
        <li key={video.youtubeId}>
          <VideoEntry video={video} />
        </li>
      ))}
    </ol>
  );
}
