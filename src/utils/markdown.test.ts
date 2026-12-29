import { afterEach, describe, expect, it, vi } from 'vitest';
import * as sanitizer from './sanitizeMarkdown';
import { MARKDOWN_MAX_LENGTH, markdownSchema } from './markdown';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('markdownSchema', () => {
  it('accepts empty Markdown', () => {
    expect(markdownSchema.parse('')).toBe('');
  });

  it('normalizes whitespace-only input to an empty string', () => {
    expect(markdownSchema.parse('   \n\t  ')).toBe('');
  });

  it('preserves permitted formatting', () => {
    const markdown = '## Screenwriting\n\n**Visual storytelling** is important.';

    expect(markdownSchema.parse(markdown)).toBe(markdown);
  });

  it('preserves meaningful indentation', () => {
    const markdown = '    const answer = 42;';

    expect(markdownSchema.parse(markdown)).toBe(markdown);
  });

  it('strips hyperlinks while preserving their labels', () => {
    expect(markdownSchema.parse('[Read more](https://example.com)')).toBe('Read more');
  });

  it('removes images', () => {
    expect(markdownSchema.parse('![Poster](https://example.com/poster.jpg)')).toBe('');
  });

  it('removes embedded scripts', () => {
    expect(markdownSchema.parse('<script>alert(1)</script>')).toBe('');
  });

  it('accepts exactly the maximum number of characters', () => {
    const markdown = 'a'.repeat(MARKDOWN_MAX_LENGTH);

    expect(markdownSchema.parse(markdown)).toBe(markdown);
  });

  it('rejects oversized input before sanitisation', () => {
    const sanitize = vi.spyOn(sanitizer, 'sanitizeMarkdown');
    const markdown = 'a'.repeat(MARKDOWN_MAX_LENGTH + 1);

    expect(markdownSchema.safeParse(markdown).success).toBe(false);
    expect(sanitize).not.toHaveBeenCalled();
  });

  it('rejects oversized sanitised output', () => {
    vi.spyOn(sanitizer, 'sanitizeMarkdown').mockReturnValueOnce({
      success: true,
      markdown: 'a'.repeat(MARKDOWN_MAX_LENGTH + 1),
      removed: {
        links: 0,
        images: 0,
        html: 0,
      },
    });

    expect(markdownSchema.safeParse('Short input').success).toBe(false);
  });

  it('propagates sanitisation errors through Zod', () => {
    vi.spyOn(sanitizer, 'sanitizeMarkdown').mockReturnValueOnce({
      success: false,
      error: 'This Markdown is too complex to process.',
    });

    const result = markdownSchema.safeParse('Complex input');

    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toBe('This Markdown is too complex to process.');
  });

  it.each([null, undefined, 42, true, {}, []])('rejects non-string input (%s)', (input) => {
    expect(markdownSchema.safeParse(input).success).toBe(false);
  });
});
