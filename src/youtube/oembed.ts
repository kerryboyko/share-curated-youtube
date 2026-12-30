import 'server-only';

import { z } from 'zod';
import { youtubeVideoIdSchema } from '@/utils/youtube';

const OEMBED_ENDPOINT = 'https://www.youtube.com/oembed';
const REQUEST_TIMEOUT_MS = 5000;

const oEmbedSchema = z.object({
  type: z.literal('video'),
  provider_name: z.literal('YouTube'),
  title: z.string().trim().min(1),
  author_name: z.string().trim().min(1),
  thumbnail_url: z.string().optional(),
});

export interface YoutubeMetadata {
  title: string;
  channelName: string;
  thumbnailUrl: string | null;
}

export type YoutubeMetadataResult =
  | {
      success: true;
      metadata: YoutubeMetadata;
    }
  | {
      success: false;
      reason: 'invalid-id' | 'unavailable' | 'invalid-response' | 'service-error';
    };

function getThumbnailUrl(value: string | undefined, videoId: string): string | null {
  if (value === undefined) {
    return null;
  }

  const url = URL.parse(value);

  if (url === null) {
    return null;
  }

  if (
    url.protocol !== 'https:' ||
    url.hostname !== 'i.ytimg.com' ||
    url.port !== '' ||
    url.username !== '' ||
    url.password !== ''
  ) {
    return null;
  }

  const expectedPath = `/vi/${videoId}/`;

  if (!url.pathname.startsWith(expectedPath)) {
    return null;
  }

  const filename = url.pathname.slice(expectedPath.length);

  if (!/^[a-zA-Z0-9_-]+\.jpg$/.test(filename)) {
    return null;
  }

  return url.origin + url.pathname;
}

function buildOEmbedUrl(videoId: string): URL {
  const url = new URL(OEMBED_ENDPOINT);

  url.searchParams.set('url', `https://www.youtube.com/watch?v=${videoId}`);
  url.searchParams.set('format', 'json');

  return url;
}

export async function getYoutubeMetadata(videoId: string): Promise<YoutubeMetadataResult> {
  const parsed = youtubeVideoIdSchema.safeParse(videoId);

  if (!parsed.success) {
    return { success: false, reason: 'invalid-id' };
  }

  const url = buildOEmbedUrl(parsed.data);

  let response: Response;

  try {
    response = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    return { success: false, reason: 'service-error' };
  }

  if (response.status === 401 || response.status === 404) {
    return { success: false, reason: 'unavailable' };
  }

  if (!response.ok) {
    return { success: false, reason: 'service-error' };
  }

  let body: unknown;

  try {
    body = await response.json();
  } catch (error) {
    return {
      success: false,
      reason: error instanceof SyntaxError ? 'invalid-response' : 'service-error',
    };
  }

  const result = oEmbedSchema.safeParse(body);

  if (!result.success) {
    return { success: false, reason: 'invalid-response' };
  }

  const { title, author_name, thumbnail_url } = result.data;

  return {
    success: true,
    metadata: {
      title,
      channelName: author_name,
      thumbnailUrl: getThumbnailUrl(thumbnail_url, parsed.data),
    },
  };
}
