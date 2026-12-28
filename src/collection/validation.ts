import { z } from 'zod';

export const collectionSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, 'Enter a collection URL.')
  .max(100, 'Collection URLs cannot exceed 100 characters.')
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use letters, digits and single hyphens between words.');

export const collectionVisibilitySchema = z.enum(['public', 'unlisted', 'private']);

export const collectionSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Enter a collection title.')
    .max(150, 'Collection titles cannot exceed 150 characters.'),
  slug: collectionSlugSchema,
  description: z
    .string()
    .trim()
    .max(5000, 'Descriptions cannot exceed 5,000 characters.')
    .default(''),
  visibility: collectionVisibilitySchema.default('private'),
});

export type CollectionFormData = z.infer<typeof collectionSchema>;

export type CollectionVisibility = z.infer<typeof collectionVisibilitySchema>;

export function generateCollectionSlug(title: string): string {
  return title
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 100)
    .replace(/^-|-$/g, '');
}
