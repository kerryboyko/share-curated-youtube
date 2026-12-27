import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { settings } from './config';

export async function authClient(readOnly = false) {
  const env = settings();
  if (!env) {
    throw new Error('Missing Supabase configuration');
  }
  const store = await cookies();
  return createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll: () => store.getAll(),
        setAll(values) {
          // Proxy handles refresh for read-only Server Components.
          if (readOnly) {
            return;
          }
          for (const { name, value, options } of values) {
            store.set(name, value, options);
          }
        },
      },
    },
  );
}
