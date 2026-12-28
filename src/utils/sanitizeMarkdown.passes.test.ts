import type * as RemarkModule from 'remark';
import { remark } from 'remark';
import { afterEach, expect, it, vi } from 'vitest';
import { sanitizeMarkdown } from './sanitizeMarkdown';

vi.mock('remark', async () => {
  const { remark: createProcessor } = await vi.importActual<typeof RemarkModule>('remark');

  const shared = createProcessor();

  return {
    remark: () => shared,
  };
});

const processor = remark();

afterEach(() => {
  vi.restoreAllMocks();
});

it('accepts Markdown cleaned on the fifth pass', () => {
  const stringify = vi
    .spyOn(processor, 'stringify')
    .mockReturnValueOnce('<br>')
    .mockReturnValueOnce('<br>')
    .mockReturnValueOnce('<br>')
    .mockReturnValueOnce('<br>')
    .mockReturnValueOnce('Clean');

  expect(sanitizeMarkdown('<br>')).toEqual({
    success: true,
    markdown: 'Clean',
    removed: {
      links: 0,
      images: 0,
      html: 5,
    },
  });

  expect(stringify).toHaveBeenCalledTimes(5);
});

it('rejects Markdown that needs a sixth modification', () => {
  const stringify = vi.spyOn(processor, 'stringify').mockReturnValue('<br>');

  expect(sanitizeMarkdown('<br>')).toEqual({
    success: false,
    error:
      'This Markdown is too complex to process. Try simplifying nested formatting or removing embedded links and HTML.',
  });

  expect(stringify).toHaveBeenCalledTimes(5);
});
