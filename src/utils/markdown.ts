import { z } from 'zod';
import { sanitizeMarkdown } from './sanitizeMarkdown';

export const MARKDOWN_MAX_LENGTH = 5000;

const lengthError = `Markdown cannot exceed ${MARKDOWN_MAX_LENGTH.toLocaleString('en-IE')} characters.`;

export const markdownSchema = z
  .string()
  .max(MARKDOWN_MAX_LENGTH, lengthError)
  .transform((value, context) => {
    const result = sanitizeMarkdown(value);

    if (!result.success) {
      context.addIssue({
        code: 'custom',
        message: result.error,
      });

      return z.NEVER;
    }

    return result.markdown.trim() === '' ? '' : result.markdown;
  })
  .pipe(z.string().max(MARKDOWN_MAX_LENGTH, lengthError));
