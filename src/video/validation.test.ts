import { describe, expect, it } from 'vitest';
import { MARKDOWN_MAX_LENGTH } from '@/utils/markdown';
import { addVideoSchema, editVideoSchema } from './validation';

const youtubeId = 'dQw4w9WgXcQ';

const video = {
  youtubeId,
  commentary: 'An excellent video.',
  startSeconds: '01:30',
  endSeconds: '04:00',
};

describe('addVideoSchema', () => {
  it('accepts a video ID with no additional information', () => {
    expect(addVideoSchema.parse({ youtubeId })).toEqual({
      youtubeId,
      commentary: '',
      startSeconds: null,
      endSeconds: null,
    });
  });

  it('normalizes a YouTube URL into a video ID', () => {
    expect(
      addVideoSchema.parse({
        youtubeId: `https://www.youtube.com/watch?v=${youtubeId}`,
      }),
    ).toMatchObject({ youtubeId });
  });

  it('normalizes timestamps into seconds', () => {
    expect(addVideoSchema.parse(video)).toEqual({
      youtubeId,
      commentary: 'An excellent video.',
      startSeconds: 90,
      endSeconds: 240,
    });
  });

  it('rejects a missing video ID', () => {
    expect(addVideoSchema.safeParse({}).success).toBe(false);
  });

  it.each(['', 'invalid', 'https://example.com', 'https://youtube.com/watch'])(
    'rejects invalid video input (%s)',
    (input) => {
      const result = addVideoSchema.safeParse({
        ...video,
        youtubeId: input,
      });

      expect(result.success).toBe(false);
      expect(result.error?.issues[0].path).toEqual(['youtubeId']);
    },
  );

  it('ignores submitted collection ownership and position', () => {
    expect(
      addVideoSchema.parse({
        youtubeId,
        ownerId: 'someone-else',
        collectionId: 'another-collection',
        position: 0,
      }),
    ).toEqual({
      youtubeId,
      commentary: '',
      startSeconds: null,
      endSeconds: null,
    });
  });

  it('allows explicitly supplied timestamps to override URL timestamps', () => {
    expect(
      addVideoSchema.parse({
        youtubeId: `https://youtu.be/${youtubeId}?t=90`,
        startSeconds: '120',
      }),
    ).toMatchObject({
      startSeconds: 120,
    });
  });

  it('allows the curator to clear a timestamp supplied by the URL', () => {
    expect(
      addVideoSchema.parse({
        youtubeId: `https://youtu.be/${youtubeId}?t=90`,
        startSeconds: '',
      }),
    ).toMatchObject({
      startSeconds: null,
    });
  });
});

describe('editVideoSchema', () => {
  it('accepts changes without requiring the video ID', () => {
    expect(
      editVideoSchema.parse({
        commentary: 'Updated commentary.',
        startSeconds: '30',
        endSeconds: '60',
      }),
    ).toEqual({
      commentary: 'Updated commentary.',
      startSeconds: 30,
      endSeconds: 60,
    });
  });

  it('ignores attempts to replace the video ID', () => {
    expect(editVideoSchema.parse(video)).not.toHaveProperty('youtubeId');
  });

  it('allows all optional fields to be cleared', () => {
    expect(
      editVideoSchema.parse({
        commentary: '',
        startSeconds: '',
        endSeconds: '',
      }),
    ).toEqual({
      commentary: '',
      startSeconds: null,
      endSeconds: null,
    });
  });
});

describe('Video commentary', () => {
  it('preserves Markdown formatting', () => {
    const commentary = 'An **excellent** example of *visual storytelling*.';

    expect(editVideoSchema.parse({ commentary }).commentary).toBe(commentary);
  });

  it('removes links while preserving their labels', () => {
    const commentary = 'An [excellent](https://example.com) video.';

    expect(editVideoSchema.parse({ commentary }).commentary).toBe('An excellent video.');
  });

  it('removes embedded HTML', () => {
    const commentary = '<script>alert("Hello")</script>';

    expect(editVideoSchema.parse({ commentary }).commentary).toBe('');
  });

  it('normalizes whitespace-only commentary', () => {
    expect(editVideoSchema.parse({ commentary: '   ' }).commentary).toBe('');
  });

  it('accepts commentary at the maximum length', () => {
    const commentary = 'a'.repeat(MARKDOWN_MAX_LENGTH);

    expect(editVideoSchema.safeParse({ commentary }).success).toBe(true);
  });

  it('rejects commentary exceeding the maximum length', () => {
    const commentary = 'a'.repeat(MARKDOWN_MAX_LENGTH + 1);

    expect(editVideoSchema.safeParse({ commentary }).success).toBe(false);
  });
});

describe('Video timestamps', () => {
  it.each([
    ['90', 90],
    ['01:30', 90],
    ['1m30s', 90],
    ['1:02:03', 3723],
    [' 90 ', 90],
    ['0', 0],
    ['', null],
    ['   ', null],
  ])('normalizes a start timestamp (%s)', (input, expected) => {
    expect(editVideoSchema.parse({ startSeconds: input }).startSeconds).toBe(expected);
  });

  it('accepts a start timestamp without an end timestamp', () => {
    expect(editVideoSchema.parse({ startSeconds: '90' })).toMatchObject({
      startSeconds: 90,
      endSeconds: null,
    });
  });

  it('accepts an end timestamp without a start timestamp', () => {
    expect(editVideoSchema.parse({ endSeconds: '90' })).toMatchObject({
      startSeconds: null,
      endSeconds: 90,
    });
  });

  it.each(['-1', 'invalid', '1:60', '1.5', 'Infinity'])(
    'rejects an invalid start timestamp (%s)',
    (startSeconds) => {
      const result = editVideoSchema.safeParse({ startSeconds });

      expect(result.success).toBe(false);
      expect(result.error?.issues[0].path).toEqual(['startSeconds']);
    },
  );

  it.each(['-1', 'invalid', '1:60', '1.5', 'Infinity'])(
    'rejects an invalid end timestamp (%s)',
    (endSeconds) => {
      const result = editVideoSchema.safeParse({ endSeconds });

      expect(result.success).toBe(false);
      expect(result.error?.issues[0].path).toEqual(['endSeconds']);
    },
  );

  it('rejects an end timestamp of zero', () => {
    const result = editVideoSchema.safeParse({ endSeconds: '0' });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({
      path: ['endSeconds'],
      message: 'The end timestamp must be greater than zero.',
    });
  });

  it.each([
    ['90', '90'],
    ['90', '89'],
    ['2:00', '1:30'],
    ['1h', '59m'],
  ])('rejects an invalid range (%s to %s)', (startSeconds, endSeconds) => {
    const result = editVideoSchema.safeParse({ startSeconds, endSeconds });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({
      path: ['endSeconds'],
      message: 'The end timestamp must be later than the start timestamp.',
    });
  });

  it('accepts a one-second range', () => {
    expect(
      editVideoSchema.safeParse({
        startSeconds: '90',
        endSeconds: '91',
      }).success,
    ).toBe(true);
  });

  it('enforces range validation when adding a video', () => {
    expect(
      addVideoSchema.safeParse({
        youtubeId,
        startSeconds: '120',
        endSeconds: '60',
      }).success,
    ).toBe(false);
  });
});
