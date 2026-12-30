import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getYoutubeMetadata } from './oembed';

vi.mock('server-only', () => ({}));

const videoId = 'dQw4w9WgXcQ';
const thumbnailUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

const metadata = {
  type: 'video',
  version: '1.0',
  provider_name: 'YouTube',
  provider_url: 'https://www.youtube.com/',
  title: 'Example video',
  author_name: 'Example channel',
  author_url: 'https://www.youtube.com/@example',
  thumbnail_url: thumbnailUrl,
  thumbnail_width: 480,
  thumbnail_height: 360,
  width: 200,
  height: 113,
  html: '<iframe src="https://www.youtube.com/embed/example"></iframe>',
};

const fetchMock = vi.fn<typeof fetch>();

function respondWith(body: unknown, status = 200) {
  fetchMock.mockResolvedValueOnce(Response.json(body, { status }));
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

describe('getYoutubeMetadata', () => {
  it('retrieves and normalizes video metadata', async () => {
    respondWith(metadata);

    expect(await getYoutubeMetadata(videoId)).toEqual({
      success: true,
      metadata: {
        title: 'Example video',
        channelName: 'Example channel',
        thumbnailUrl,
      },
    });
  });

  it('constructs the request using the official oEmbed endpoint', async () => {
    respondWith(metadata);

    await getYoutubeMetadata(videoId);

    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [request] = fetchMock.mock.calls[0];
    const url = new URL(String(request));

    expect(url.origin).toBe('https://www.youtube.com');
    expect(url.pathname).toBe('/oembed');
    expect(url.searchParams.get('url')).toBe(`https://www.youtube.com/watch?v=${videoId}`);
    expect(url.searchParams.get('format')).toBe('json');
  });

  it('requests JSON without credentials, redirects or framework caching', async () => {
    respondWith(metadata);

    await getYoutubeMetadata(videoId);

    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      expect.any(URL),
      expect.objectContaining({
        method: 'GET',
        headers: {
          Accept: 'application/json',
        },
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it('applies a five-second timeout', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');

    respondWith(metadata);

    await getYoutubeMetadata(videoId);

    expect(timeout).toHaveBeenCalledWith(5000);
  });

  it('trims surrounding whitespace from titles and channel names', async () => {
    respondWith({
      ...metadata,
      title: '  Example video  ',
      author_name: '  Example channel  ',
    });

    expect(await getYoutubeMetadata(videoId)).toMatchObject({
      success: true,
      metadata: {
        title: 'Example video',
        channelName: 'Example channel',
      },
    });
  });

  it('discards the HTML supplied by the provider', async () => {
    respondWith({
      ...metadata,
      html: '<script>alert("Hello")</script>',
    });

    expect(await getYoutubeMetadata(videoId)).toEqual({
      success: true,
      metadata: {
        title: 'Example video',
        channelName: 'Example channel',
        thumbnailUrl,
      },
    });
  });

  it('preserves international characters', async () => {
    respondWith({
      ...metadata,
      title: 'Scannánaíocht agus scéalaíocht',
      author_name: 'Sinéad',
    });

    expect(await getYoutubeMetadata(videoId)).toMatchObject({
      success: true,
      metadata: {
        title: 'Scannánaíocht agus scéalaíocht',
        channelName: 'Sinéad',
      },
    });
  });

  it.each([
    '',
    'invalid',
    'abcdefghij',
    'abcdefghijkl',
    'https://example.com',
    `https://youtu.be/${videoId}`,
    '../something',
  ])('rejects invalid video IDs before making a request (%s)', async (input) => {
    expect(await getYoutubeMetadata(input)).toEqual({
      success: false,
      reason: 'invalid-id',
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('YouTube thumbnails', () => {
  it('accepts metadata without a thumbnail', async () => {
    respondWith({
      ...metadata,
      thumbnail_url: undefined,
    });

    expect(await getYoutubeMetadata(videoId)).toMatchObject({
      success: true,
      metadata: {
        thumbnailUrl: null,
      },
    });
  });

  it.each(['default', 'mqdefault', 'hqdefault', 'sddefault', 'maxresdefault'])(
    'accepts a valid thumbnail filename (%s)',
    async (filename) => {
      const url = `https://i.ytimg.com/vi/${videoId}/${filename}.jpg`;

      respondWith({
        ...metadata,
        thumbnail_url: url,
      });

      expect(await getYoutubeMetadata(videoId)).toMatchObject({
        success: true,
        metadata: {
          thumbnailUrl: url,
        },
      });
    },
  );

  it('removes query parameters and fragments from thumbnails', async () => {
    respondWith({
      ...metadata,
      thumbnail_url: `${thumbnailUrl}?tracking=123#fragment`,
    });

    expect(await getYoutubeMetadata(videoId)).toMatchObject({
      success: true,
      metadata: {
        thumbnailUrl,
      },
    });
  });

  it.each([
    '',
    'not a URL',
    `http://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    `https://example.com/vi/${videoId}/hqdefault.jpg`,
    `https://i.ytimg.com.example.com/vi/${videoId}/hqdefault.jpg`,
    `https://i.ytimg.com:8080/vi/${videoId}/hqdefault.jpg`,
    `https://user@i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    `https://:password@i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    `https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg`,
    `https://i.ytimg.com/other/${videoId}/hqdefault.jpg`,
    `https://i.ytimg.com/vi/${videoId}/image.svg`,
    `https://i.ytimg.com/vi/${videoId}/nested/image.jpg`,
    `https://i.ytimg.com/vi/${videoId}/`,
  ])('discards an invalid thumbnail while retaining metadata (%s)', async (url) => {
    respondWith({
      ...metadata,
      thumbnail_url: url,
    });

    expect(await getYoutubeMetadata(videoId)).toEqual({
      success: true,
      metadata: {
        title: 'Example video',
        channelName: 'Example channel',
        thumbnailUrl: null,
      },
    });
  });
});

describe('YouTube metadata errors', () => {
  it.each([401, 404])('handles unavailable videos (HTTP %i)', async (status) => {
    respondWith({}, status);

    expect(await getYoutubeMetadata(videoId)).toEqual({
      success: false,
      reason: 'unavailable',
    });
  });

  it.each([400, 403, 429, 500, 502, 503, 504])(
    'handles service errors (HTTP %i)',
    async (status) => {
      respondWith({}, status);

      expect(await getYoutubeMetadata(videoId)).toEqual({
        success: false,
        reason: 'service-error',
      });
    },
  );

  it('handles network failures', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Network failure'));

    expect(await getYoutubeMetadata(videoId)).toEqual({
      success: false,
      reason: 'service-error',
    });
  });

  it('handles request timeouts', async () => {
    fetchMock.mockRejectedValueOnce(new DOMException('Request timed out', 'TimeoutError'));

    expect(await getYoutubeMetadata(videoId)).toEqual({
      success: false,
      reason: 'service-error',
    });
  });

  it('handles a connection failure while reading the response', async () => {
    const response = Response.json(metadata);

    vi.spyOn(response, 'json').mockRejectedValueOnce(new TypeError('Connection interrupted'));

    fetchMock.mockResolvedValueOnce(response);

    expect(await getYoutubeMetadata(videoId)).toEqual({
      success: false,
      reason: 'service-error',
    });
  });

  it('rejects malformed JSON', async () => {
    fetchMock.mockResolvedValueOnce(new Response('<html>Unexpected response</html>'));

    expect(await getYoutubeMetadata(videoId)).toEqual({
      success: false,
      reason: 'invalid-response',
    });
  });

  it.each([
    null,
    [],
    {},
    { ...metadata, type: 'photo' },
    { ...metadata, provider_name: 'Another provider' },
    { ...metadata, title: undefined },
    { ...metadata, title: '' },
    { ...metadata, title: '   ' },
    { ...metadata, title: 123 },
    { ...metadata, author_name: undefined },
    { ...metadata, author_name: '' },
    { ...metadata, author_name: '   ' },
    { ...metadata, thumbnail_url: 123 },
  ])('rejects invalid metadata (%j)', async (body) => {
    respondWith(body);

    expect(await getYoutubeMetadata(videoId)).toEqual({
      success: false,
      reason: 'invalid-response',
    });
  });
});
