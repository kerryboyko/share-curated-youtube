import { AuthError } from '@supabase/supabase-js';
import { redirect } from 'next/navigation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { authClient } from '../server';
import { signIn, signOut } from './actions';

type Auth = Awaited<ReturnType<typeof authClient>>['auth'];

const auth = vi.hoisted(() => ({
  signInWithOAuth: vi.fn<Auth['signInWithOAuth']>(),
  signOut: vi.fn<Auth['signOut']>(),
}));

vi.mock('../server', () => ({
  authClient: async () => ({ auth }),
}));

vi.mock('next/navigation', () => ({
  redirect: vi.fn<typeof redirect>(),
}));

const oauthUrl = 'https://example.invalid/auth/v1/authorize?provider=google';
const redirected = new Error('Redirect');

beforeEach(() => {
  vi.resetAllMocks();

  vi.stubEnv('SITE_URL', undefined);
  vi.stubEnv('URL', undefined);

  vi.mocked(redirect).mockImplementation(() => {
    throw redirected;
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('signIn', () => {
  it.each([
    ['https://site.example', 'https://deploy.example', 'https://site.example/auth/callback'],
    [undefined, 'https://deploy.example', 'https://deploy.example/auth/callback'],
    [undefined, undefined, 'http://localhost:3000/auth/callback'],
  ] as const)('uses %s and %s to build %s', async (siteUrl, url, redirectTo) => {
    vi.stubEnv('SITE_URL', siteUrl);
    vi.stubEnv('URL', url);

    auth.signInWithOAuth.mockResolvedValue({
      data: { provider: 'google', url: oauthUrl },
      error: null,
    });

    await expect(signIn()).rejects.toBe(redirected);

    expect(redirect).toHaveBeenCalledExactlyOnceWith(oauthUrl);

    expect(auth.signInWithOAuth).toHaveBeenCalledExactlyOnceWith({
      provider: 'google',
      options: { redirectTo },
    });
  });

  it('handles an OAuth error', async () => {
    auth.signInWithOAuth.mockResolvedValue({
      data: { provider: 'google', url: null },
      error: new AuthError('Login failed'),
    });

    await expect(signIn()).rejects.toBe(redirected);

    expect(redirect).toHaveBeenCalledExactlyOnceWith('/?error=login');
  });

  it('handles an empty authorization URL without an error', async () => {
    auth.signInWithOAuth.mockResolvedValue({
      data: { provider: 'google', url: '' },
      error: null,
    });

    await expect(signIn()).rejects.toBe(redirected);

    expect(redirect).toHaveBeenCalledExactlyOnceWith('/?error=login');
  });
});

describe('signOut', () => {
  it.each([
    [null, '/'],
    [new AuthError('Logout failed'), '/?error=logout'],
  ] as const)('redirects to the correct destination for %s', async (error, destination) => {
    auth.signOut.mockResolvedValue({ error });

    await expect(signOut()).rejects.toBe(redirected);

    expect(redirect).toHaveBeenCalledExactlyOnceWith(destination);
    expect(auth.signOut).toHaveBeenCalledExactlyOnceWith({ scope: 'local' });
  });
});
