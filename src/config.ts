import { z } from 'zod';

export const config = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url({ protocol: /^https$/ }),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().regex(/^sb_publishable_[\w-]+$/),
});

export function settings() {
  return config.safeParse(process.env).data;
}
