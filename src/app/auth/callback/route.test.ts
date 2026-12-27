import { AuthError } from '@supabase/supabase-js';
import { redirect } from 'next/navigation';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { settings } from '../../../config';
import type { authClient } from '../../../server';
import { GET } from './route';

type Auth = Awaited<ReturnType<typeof authClient>>['auth'];
type Exchange = Auth['exchangeCodeForSession'];
type Result = Pick<Awaited<ReturnType<Exchange>>, 'error'>;

const exchangeCodeForSession = vi.hoisted(() =>
  vi.fn<(...args: Parameters<Exchange>) => Promise<Result>>(),
);

vi.mock('../../../server', () => ({
  authClient: async () => ({ auth: { exchangeCodeForSession } }),
}));

vi.mock('../../../config', () => ({
  settings: vi.fn<typeof settings>(),
}));

vi.mock('next/navigation', () => ({
  redirect: vi.fn<typeof redirect>(),
}));

const redirected = new Error('Redirect');

async function expectRedirect(query: string, destination: string) {
  const request = new Request('http://localhost:3000/auth/callback' + query);

  await expect(GET(request)).rejects.toBe(redirected);

  expect(redirect).toHaveBeenCalledExactlyOnceWith(destination);
}

describe('GET /auth/callback', () => {
  beforeEach(() => {
    vi.resetAllMocks();

    vi.mocked(settings).mockReturnValue({
      NEXT_PUBLIC_SUPABASE_URL: 'https://example.invalid',
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    });

    vi.mocked(redirect).mockImplementation(() => {
      throw redirected;
    });
  });

  it.each(['', '?code=', '?error=access_denied'])(
    'skips the exchange without a usable code (%s)',
    async (query) => {
      await expectRedirect(query, '/?error=callback');

      expect(exchangeCodeForSession).not.toHaveBeenCalled();
    },
  );

  it('skips the exchange when configuration is missing', async () => {
    vi.mocked(settings).mockReturnValue(undefined);

    await expectRedirect('?code=valid', '/?error=callback');

    expect(exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it('exchanges the decoded code and redirects home', async () => {
    exchangeCodeForSession.mockResolvedValue({ error: null });

    await expectRedirect('?code=a%2Bb%3D', '/');

    expect(exchangeCodeForSession).toHaveBeenCalledExactlyOnceWith('a+b=');
  });

  it('ignores an external redirect target after a successful exchange', async () => {
    exchangeCodeForSession.mockResolvedValue({ error: null });

    await expectRedirect('?code=valid&next=https://example.invalid', '/');

    expect(exchangeCodeForSession).toHaveBeenCalledExactlyOnceWith('valid');
  });

  it('redirects to the callback error page when Supabase rejects the code', async () => {
    exchangeCodeForSession.mockResolvedValue({
      error: new AuthError('Expired code'),
    });

    await expectRedirect('?code=expired', '/?error=callback');

    expect(exchangeCodeForSession).toHaveBeenCalledExactlyOnceWith('expired');
  });
});
