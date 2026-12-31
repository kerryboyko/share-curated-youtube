import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { settings } from './config';

/* This is automatically discovered middleware by Next.js */

export async function proxy(request: NextRequest) {
  const env = settings();
  let response = NextResponse.next({ request });
  if (env && request.nextUrl.pathname !== '/auth/callback') {
    const client = createServerClient(
      env.NEXT_PUBLIC_SUPABASE_URL,
      env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      {
        cookies: {
          getAll: () => request.cookies.getAll(),
          setAll(values) {
            for (const { name, value } of values) {
              request.cookies.set(name, value);
            }
            response = NextResponse.next({ request });
            for (const { name, value, options } of values) {
              response.cookies.set(name, value, options);
            }
          },
        },
      },
    );
    await client.auth.getClaims();
  }
  response.headers.set('Cache-Control', 'private, no-store, max-age=0, must-revalidate');
  return response;
}

export const config = {
  matcher: [
    '/',
    '/auth/callback',
    '/onboarding',
    '/:username',
    '/:username/edit',
    '/:username/create-collection',
    '/:username/collections',
    '/:username/c/:slug',
    '/:username/c/:slug/edit',
    '/:username/c/:slug/add-video',
  ],
};
