import type { createServerClient } from '@supabase/ssr';
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { settings } from './config';
import { config, proxy } from './proxy';

type ClientArgs = Parameters<typeof createServerClient>;
type Client = { auth: { getClaims: () => Promise<void> } };

const create = vi.hoisted(() => vi.fn<(...args: ClientArgs) => Client>());

vi.mock('@supabase/ssr', () => ({ createServerClient: create }));
vi.mock('./config', () => ({ settings: vi.fn<typeof settings>() }));

const env = {
  NEXT_PUBLIC_SUPABASE_URL: 'https://example.invalid',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
};

const cacheControl = 'private, no-store, max-age=0, must-revalidate';

function request(path = '/kerryann') {
  return new NextRequest(new URL(path, 'http://localhost:3000'), {
    headers: { cookie: 'session=old; theme=dark' },
  });
}

describe('proxy', () => {
  const getClaims = vi.fn<() => Promise<void>>();

  beforeEach(() => {
    vi.resetAllMocks();

    vi.mocked(settings).mockReturnValue(env);
    getClaims.mockResolvedValue(undefined);
    create.mockReturnValue({ auth: { getClaims } });
  });

  it.each([
    ['missing configuration', '/', undefined],
    ['OAuth callback', '/auth/callback?code=test', env],
  ] as const)('passes through without refreshing for %s', async (_, path, value) => {
    vi.mocked(settings).mockReturnValue(value);

    const response = await proxy(request(path));

    expect(create).not.toHaveBeenCalled();
    expect(response.headers.get('x-middleware-next')).toBe('1');
    expect(response.cookies.getAll()).toEqual([]);
    expect(response.headers.get('cache-control')).toBe(cacheControl);
  });

  it('checks claims using the configured client and incoming cookies', async () => {
    const response = await proxy(request());

    expect(create).toHaveBeenCalledExactlyOnceWith(
      env.NEXT_PUBLIC_SUPABASE_URL,
      env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      expect.any(Object),
    );

    expect(getClaims).toHaveBeenCalledTimes(1);

    const { cookies } = create.mock.calls[0][2];

    expect(await cookies.getAll()).toEqual([
      { name: 'session', value: 'old' },
      { name: 'theme', value: 'dark' },
    ]);

    expect(response.cookies.getAll()).toEqual([]);
    expect(response.headers.get('cache-control')).toBe(cacheControl);
  });

  it('forwards refreshed cookies downstream and sends their options to the browser', async () => {
    const req = request();

    const writes = [
      {
        name: 'session',
        value: 'new',
        options: { httpOnly: true, path: '/' },
      },
      {
        name: 'refresh',
        value: 'token',
        options: { secure: true, path: '/' },
      },
    ];

    getClaims.mockImplementationOnce(async () => {
      const { setAll } = create.mock.calls[0][2].cookies;

      if (!setAll) {
        throw new Error('Expected proxy to provide setAll');
      }

      await setAll(writes, {});
    });

    const response = await proxy(req);

    expect(req.cookies.get('session')?.value).toBe('new');
    expect(req.cookies.get('refresh')?.value).toBe('token');
    expect(req.cookies.get('theme')?.value).toBe('dark');

    expect(response.headers.get('x-middleware-request-cookie')).toBe(req.headers.get('cookie'));

    expect(response.cookies.getAll()).toHaveLength(2);

    for (const { name, value, options } of writes) {
      expect(response.cookies.get(name)).toMatchObject({
        name,
        value,
        ...options,
      });
    }

    expect(response.headers.get('cache-control')).toBe(cacheControl);
  });
});

describe('proxy matcher', () => {
  it.each([
    ['/', true],
    ['/kerryann', true],
    ['/kerryann/edit', true],
    ['/onboarding', true],
    ['/auth/callback?code=test', true],
    ['/_next/static/chunk.js', false],
    ['/api/example', false],
  ] as const)('matches %s: %s', (url, expected) => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(expected);
  });
});
