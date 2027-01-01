import { describe, expect, it } from 'vitest';
import {
  buildYoutubeUrl,
  parseYoutubeVideo,
  parseYoutubeVideoId,
  youtubeVideoIdSchema,
  youtubeVideoSchema,
} from './youtube';

const videoId = 'dQw4w9WgXcQ';

describe('youtubeVideoIdSchema', () => {
  it.each([
    videoId,
    'abcdefghijk',
    'ABCDEFGHIJK',
    '12345678901',
    'abc_def-123',
    '_abcdefghij',
    '-abcdefghij',
  ])('accepts a valid video ID (%s)', (input) => {
    expect(youtubeVideoIdSchema.safeParse(input).success).toBe(true);
  });

  it.each([
    '',
    'abcdefghij',
    'abcdefghijkl',
    'abc defghij',
    'abc.defghij',
    'abc/defghij',
    'abc?defghij',
    'abc=defghij',
    'ébcdefghijk',
  ])('rejects an invalid video ID (%s)', (input) => {
    expect(youtubeVideoIdSchema.safeParse(input).success).toBe(false);
  });
});

describe('parseYoutubeVideoId', () => {
  it.each([
    videoId,
    `https://youtube.com/watch?v=${videoId}`,
    `https://www.youtube.com/watch?v=${videoId}`,
    `https://m.youtube.com/watch?v=${videoId}`,
    `https://music.youtube.com/watch?v=${videoId}`,
    `https://youtu.be/${videoId}`,
    `https://www.youtu.be/${videoId}`,
    `https://www.youtube.com/shorts/${videoId}`,
    `https://www.youtube.com/live/${videoId}`,
    `https://www.youtube.com/embed/${videoId}`,
    `https://youtube-nocookie.com/embed/${videoId}`,
    `https://www.youtube-nocookie.com/embed/${videoId}`,
    `http://www.youtube.com/watch?v=${videoId}`,
  ])('extracts the video ID from %s', (input) => {
    expect(parseYoutubeVideoId(input)).toBe(videoId);
  });

  it.each([
    `https://www.youtube.com/watch?v=${videoId}&t=120`,
    `https://www.youtube.com/watch?t=120&v=${videoId}`,
    `https://www.youtube.com/watch?v=${videoId}&list=PL123&index=4`,
    `https://youtu.be/${videoId}?si=abc123`,
    `https://youtu.be/${videoId}?t=1m30s`,
    `https://youtu.be/${videoId}#t=90`,
    `https://www.youtube.com/embed/${videoId}?start=30&end=90`,
    `https://www.youtube.com/shorts/${videoId}?feature=share`,
  ])('ignores additional URL parameters (%s)', (input) => {
    expect(parseYoutubeVideoId(input)).toBe(videoId);
  });

  it.each([
    `  ${videoId}  `,
    `  https://youtu.be/${videoId}  `,
    `\nhttps://www.youtube.com/watch?v=${videoId}\n`,
  ])('trims surrounding whitespace (%s)', (input) => {
    expect(parseYoutubeVideoId(input)).toBe(videoId);
  });

  it('preserves the case of the video ID', () => {
    expect(parseYoutubeVideoId(`https://youtu.be/${videoId}`)).toBe(videoId);
  });

  it('accepts case-insensitive hostnames', () => {
    expect(parseYoutubeVideoId(`https://WWW.YOUTUBE.COM/watch?v=${videoId}`)).toBe(videoId);
  });

  it.each([
    '',
    '   ',
    'not a URL',
    'abcdefghij',
    'abcdefghijkl',
    'https://youtube.com',
    'https://youtube.com/watch',
    'https://youtube.com/watch?v=',
    'https://youtube.com/watch?v=invalid',
    'https://youtu.be/',
    'https://youtu.be/invalid',
    'https://www.youtube.com/shorts/',
    'https://www.youtube.com/embed/',
    'https://www.youtube.com/live/',
    'https://www.youtube.com/playlist?list=PL123',
    'https://www.youtube.com/@kerryann',
    'https://www.youtube.com/channel/UC123',
    `https://youtu.be/${videoId}/extra`,
    `https://youtube.com/shorts/${videoId}/extra`,
    `https://youtube.com/unknown/${videoId}`,
    `https://youtube-nocookie.com/watch?v=${videoId}`,
    `https://youtube-nocookie.com/shorts/${videoId}`,
    `https://youtube-nocookie.com/embed/${videoId}/extra`,
  ])('rejects malformed or unsupported input (%s)', (input) => {
    expect(parseYoutubeVideoId(input)).toBeNull();
  });

  it.each([
    `https://example.com/watch?v=${videoId}`,
    `https://youtube.com.example.com/watch?v=${videoId}`,
    `https://notyoutube.com/watch?v=${videoId}`,
    `https://example.com/youtube.com/watch?v=${videoId}`,
    `https://example.youtube.com/watch?v=${videoId}`,
    `https://youtube.com@example.com/watch?v=${videoId}`,
    `https://example.com@youtube.com/watch?v=${videoId}`,
    `https://:password@youtube.com/watch?v=${videoId}`,
    `https://youtube.com:8080/watch?v=${videoId}`,
    `ftp://youtube.com/watch?v=${videoId}`,
    `javascript:alert('${videoId}')`,
    `//youtube.com/watch?v=${videoId}`,
  ])('rejects unsupported hosts, credentials and protocols (%s)', (input) => {
    expect(parseYoutubeVideoId(input)).toBeNull();
  });
});

describe('youtubeVideoSchema', () => {
  it('transforms a YouTube URL into a video ID', () => {
    expect(youtubeVideoSchema.parse(`https://youtu.be/${videoId}`)).toBe(videoId);
  });

  it('accepts a raw video ID', () => {
    expect(youtubeVideoSchema.parse(videoId)).toBe(videoId);
  });

  it('provides a user-friendly validation error', () => {
    const result = youtubeVideoSchema.safeParse('not a video');

    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toBe('Enter a valid YouTube video URL or video ID.');
  });

  it.each([null, undefined, 123, {}, []])('rejects non-string input (%j)', (input) => {
    expect(youtubeVideoSchema.safeParse(input).success).toBe(false);
  });
});

describe('parseYoutubeVideo', () => {
  it('accepts a raw video ID without timestamps', () => {
    expect(parseYoutubeVideo(videoId)).toEqual({
      videoId,
      startSeconds: null,
      endSeconds: null,
    });
  });

  it('accepts a URL without timestamps', () => {
    expect(parseYoutubeVideo(`https://youtu.be/${videoId}`)).toEqual({
      videoId,
      startSeconds: null,
      endSeconds: null,
    });
  });

  it.each([
    ['?t=90', 90],
    ['?t=90s', 90],
    ['?t=1m30s', 90],
    ['?t=1h2m3s', 3723],
    ['?t=0', 0],
    ['?start=90', 90],
    ['#t=90', 90],
    ['#t=1m30s', 90],
    ['?si=abc123&t=90', 90],
  ])('extracts the start timestamp from %s', (suffix, expected) => {
    expect(parseYoutubeVideo(`https://youtu.be/${videoId}${suffix}`)).toEqual({
      videoId,
      startSeconds: expected,
      endSeconds: null,
    });
  });

  it('extracts timestamps from a standard watch URL', () => {
    expect(parseYoutubeVideo(`https://www.youtube.com/watch?v=${videoId}&t=120`)).toEqual({
      videoId,
      startSeconds: 120,
      endSeconds: null,
    });
  });

  it('extracts both timestamps from an embedded video', () => {
    expect(parseYoutubeVideo(`https://www.youtube.com/embed/${videoId}?start=30&end=90`)).toEqual({
      videoId,
      startSeconds: 30,
      endSeconds: 90,
    });
  });

  it('accepts an end timestamp without a start timestamp', () => {
    expect(parseYoutubeVideo(`https://youtu.be/${videoId}?end=120`)).toEqual({
      videoId,
      startSeconds: null,
      endSeconds: 120,
    });
  });

  it('prioritizes t over start and fragment timestamps', () => {
    expect(parseYoutubeVideo(`https://youtu.be/${videoId}?t=30&start=60#t=90`)).toEqual({
      videoId,
      startSeconds: 30,
      endSeconds: null,
    });
  });

  it('prioritizes start over fragment timestamps', () => {
    expect(parseYoutubeVideo(`https://youtu.be/${videoId}?start=60#t=90`)).toEqual({
      videoId,
      startSeconds: 60,
      endSeconds: null,
    });
  });

  it('preserves invalid ranges for form validation', () => {
    expect(parseYoutubeVideo(`https://youtu.be/${videoId}?start=120&end=60`)).toEqual({
      videoId,
      startSeconds: 120,
      endSeconds: 60,
    });
  });

  it('ignores malformed timestamps', () => {
    expect(parseYoutubeVideo(`https://youtu.be/${videoId}?t=abc&end=xyz`)).toEqual({
      videoId,
      startSeconds: null,
      endSeconds: null,
    });
  });

  it('preserves a valid timestamp when the other is malformed', () => {
    expect(parseYoutubeVideo(`https://youtu.be/${videoId}?t=abc&end=90`)).toEqual({
      videoId,
      startSeconds: null,
      endSeconds: 90,
    });
  });

  it('trims surrounding whitespace', () => {
    expect(parseYoutubeVideo(`  https://youtu.be/${videoId}?t=90  `)).toEqual({
      videoId,
      startSeconds: 90,
      endSeconds: null,
    });
  });

  it.each([
    '',
    'invalid',
    'https://example.com/watch?v=abcdefghijk&t=90',
    'https://youtube.com/watch?t=90',
  ])('rejects invalid video input (%s)', (input) => {
    expect(parseYoutubeVideo(input)).toBeNull();
  });
});

describe('buildYoutubeUrl', () => {
  it('constructs a canonical YouTube URL', () => {
    expect(buildYoutubeUrl(videoId)).toBe(`https://www.youtube.com/watch?v=${videoId}`);
  });

  it('includes a positive start timestamp', () => {
    expect(buildYoutubeUrl(videoId, 90)).toBe(`https://www.youtube.com/watch?v=${videoId}&t=90`);
  });

  it('omits a zero timestamp', () => {
    expect(buildYoutubeUrl(videoId, 0)).toBe(`https://www.youtube.com/watch?v=${videoId}`);
  });

  it('omits a null timestamp', () => {
    expect(buildYoutubeUrl(videoId, null)).toBe(`https://www.youtube.com/watch?v=${videoId}`);
  });
});
