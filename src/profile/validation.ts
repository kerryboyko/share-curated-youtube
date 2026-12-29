import { z } from 'zod';
import { markdownSchema } from '../utils/markdown';

const reserved = new Set([
  'admin',
  'api',
  'auth',
  'login',
  'logout',
  'settings',
  'about',
  'signup',
  'dashboard',
  'edit',
  'c',
  'onboarding',
]);

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9][a-z0-9_-]{2,39}$/,
    'Use 3–40 letters, digits, underscores or hyphens. Start with a letter or digit.',
  )
  .refine((value) => !reserved.has(value), 'That username is reserved.');

export const profileSchema = z.object({
  username: usernameSchema,
  displayName: z.string().trim().min(1, 'Enter a display name.').max(100),
  bio: markdownSchema,
});
