import { z } from 'zod';
import { markdownSchema } from '@/utils/markdown';
import { parseTimestamp } from '@/utils/timestamp';
import { youtubeVideoSchema } from '@/utils/youtube';

const timestampSchema = z
  .string()
  .trim()
  .default('')
  .transform((value, context) => {
    if (value === '') {
      return null;
    }

    const seconds = parseTimestamp(value);

    if (seconds === null) {
      context.addIssue({
        code: 'custom',
        message: 'Enter a valid timestamp, such as 90, 01:30 or 1m30s.',
      });

      return z.NEVER;
    }

    return seconds;
  });

const videoDetailsSchema = z.object({
  commentary: markdownSchema.default(''),
  startSeconds: timestampSchema,
  endSeconds: timestampSchema,
});

type VideoDetails = z.infer<typeof videoDetailsSchema>;

function validateTimestampRange(
  { startSeconds, endSeconds }: VideoDetails,
  context: z.RefinementCtx,
): void {
  if (endSeconds === null) {
    return;
  }

  if (endSeconds === 0) {
    context.addIssue({
      code: 'custom',
      path: ['endSeconds'],
      message: 'The end timestamp must be greater than zero.',
    });

    return;
  }

  if (startSeconds !== null && endSeconds <= startSeconds) {
    context.addIssue({
      code: 'custom',
      path: ['endSeconds'],
      message: 'The end timestamp must be later than the start timestamp.',
    });
  }
}

export const addVideoSchema = videoDetailsSchema
  .extend({
    youtubeId: youtubeVideoSchema,
  })
  .superRefine(validateTimestampRange);

export const editVideoSchema = videoDetailsSchema.superRefine(validateTimestampRange);

export type AddVideoData = z.infer<typeof addVideoSchema>;
export type EditVideoData = z.infer<typeof editVideoSchema>;
