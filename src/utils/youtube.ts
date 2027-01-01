/* We're going to support these URLS 

| Format | Example |
|---|---|
| Standard | `https://www.youtube.com/watch?v=dQw4w9WgXcQ` |
| Shortened | `https://youtu.be/dQw4w9WgXcQ` |
| Mobile | `https://m.youtube.com/watch?v=dQw4w9WgXcQ` |
| Shorts | `https://www.youtube.com/shorts/dQw4w9WgXcQ` |
| Live | `https://www.youtube.com/live/dQw4w9WgXcQ` |
| Embed | `https://www.youtube.com/embed/dQw4w9WgXcQ` |
| Privacy-enhanced embed | `https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ` |
| YouTube Music | `https://music.youtube.com/watch?v=dQw4w9WgXcQ` |
| Raw video ID | `dQw4w9WgXcQ` |

*/

import { z } from 'zod';
import { parseTimestamp } from './timestamp';

export interface YoutubeVideo {
  videoId: string;
  startSeconds: number | null;
  endSeconds: number | null;
}

const youtubeHosts = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
]);

const youtubeEmbedHosts = new Set(['youtube-nocookie.com', 'www.youtube-nocookie.com']);

const youtubeShortHosts = new Set(['youtu.be', 'www.youtu.be']);

const youtubeVideoPaths = new Set(['shorts', 'embed', 'live']);

export const youtubeVideoIdSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{11}$/, 'Invalid YouTube video ID.');

function extractVideoId(url: URL): string | null {
  const { hostname, pathname, searchParams } = url;
  const segments = pathname.split('/').filter(Boolean);

  if (youtubeShortHosts.has(hostname)) {
    return segments.length === 1 ? segments[0] : null;
  }

  if (youtubeEmbedHosts.has(hostname)) {
    return segments.length === 2 && segments[0] === 'embed' ? segments[1] : null;
  }

  if (!youtubeHosts.has(hostname)) {
    return null;
  }

  if (pathname === '/watch') {
    return searchParams.get('v');
  }

  if (segments.length === 2 && youtubeVideoPaths.has(segments[0])) {
    return segments[1];
  }

  return null;
}

export function parseYoutubeVideoId(input: string): string | null {
  const value = input.trim();

  if (youtubeVideoIdSchema.safeParse(value).success) {
    return value;
  }

  const url = URL.parse(value);

  if (url === null) {
    return null;
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return null;
  }

  if (url.username !== '' || url.password !== '' || url.port !== '') {
    return null;
  }

  const videoId = extractVideoId(url);
  const parsed = youtubeVideoIdSchema.safeParse(videoId);

  return parsed.success ? parsed.data : null;
}

export const youtubeVideoSchema = z.string().transform((input, context) => {
  const videoId = parseYoutubeVideoId(input);

  if (videoId === null) {
    context.addIssue({
      code: 'custom',
      message: 'Enter a valid YouTube video URL or video ID.',
    });

    return z.NEVER;
  }

  return videoId;
});

/*

I've deliberately kept timestamp extraction independent of range validation.

if somebody pastes a URL containing ?start=120&end=60, we'll populate both fields and
allow the form validation to explain what's wrong. Silently discarding either value would be confusing.

Similarly, a malformed timestamp shouldn't invalidate an otherwise valid video URL.

*/

function extractStartTimestamp(url: URL): number | null {
  const fragment = new URLSearchParams(url.hash.slice(1));

  const timestamp = url.searchParams.get('t') ?? url.searchParams.get('start') ?? fragment.get('t');

  return timestamp === null ? null : parseTimestamp(timestamp);
}

function extractEndTimestamp(url: URL): number | null {
  const timestamp = url.searchParams.get('end');

  return timestamp === null ? null : parseTimestamp(timestamp);
}

export function parseYoutubeVideo(input: string): YoutubeVideo | null {
  const videoId = parseYoutubeVideoId(input);

  if (videoId === null) {
    return null;
  }

  const url = URL.parse(input.trim());

  if (url === null) {
    return {
      videoId,
      startSeconds: null,
      endSeconds: null,
    };
  }

  return {
    videoId,
    startSeconds: extractStartTimestamp(url),
    endSeconds: extractEndTimestamp(url),
  };
}

/* We're deliberately reconstructing the URL from our stored values. 
   Any tracking parameters from the originally submitted URL are discarded. */
export function buildYoutubeUrl(videoId: string, startSeconds: number | null = null): string {
  const url = new URL('https://www.youtube.com/watch');

  url.searchParams.set('v', videoId);

  if (startSeconds !== null && startSeconds > 0) {
    url.searchParams.set('t', String(startSeconds));
  }

  return url.href;
}
