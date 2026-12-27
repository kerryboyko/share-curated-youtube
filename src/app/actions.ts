'use server';

import { redirect } from 'next/navigation';
import { authClient } from '../server';

export async function signIn() {
  const client = await authClient();
  const origin = process.env.SITE_URL || process.env.URL || 'http://localhost:3000';
  const { data, error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: new URL('/auth/callback', origin).href },
  });
  if (error || !data.url) {
    redirect('/?error=login');
  }
  redirect(data.url);
}

export async function signOut() {
  const client = await authClient();
  const { error } = await client.auth.signOut({ scope: 'local' });
  redirect(error ? '/?error=logout' : '/');
}
