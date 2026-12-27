import type { createServerClient } from '@supabase/ssr';
import type { cookies } from 'next/headers';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { settings } from './config';
import { authClient } from './server';

type Store = Awaited<ReturnType<typeof cookies>>;
type ClientArgs = Parameters<typeof createServerClient>;

const mocks = vi.hoisted(() => ({
  cookies: vi.fn<() => Promise<Pick<Store, 'getAll' | 'set'>>>(),
  create: vi.fn<(...args: ClientArgs) => object>(),
}));

vi.mock('next/headers', () => ({ cookies: mocks.cookies }));
vi.mock('@supabase/ssr', () => ({ createServerClient: mocks.create }));
vi.mock('./config', () => ({ settings: vi.fn<typeof settings>() }));

const env = {
  NEXT_PUBLIC_SUPABASE_URL: 'https://example.invalid',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
};

const store = {
  getAll: vi.fn<Store['getAll']>(),
  set: vi.fn<Store['set']>(),
};

const writes = [
  {
    name: 'session',
    value: 'new',
    options: { httpOnly: true, path: '/' },
  },
  {
    name: 'expired',
    value: '',
    options: { maxAge: 0 },
  },
];

async function adapter(readOnly?: boolean) {
  await authClient(readOnly);

  const { getAll, setAll } = mocks.create.mock.calls[0][2].cookies;

  if (!setAll) {
    throw new Error('Expected authClient to provide setAll');
  }

  return { getAll, setAll };
}

describe('authClient', () => {
  beforeEach(() => {
    vi.resetAllMocks();

    vi.mocked(settings).mockReturnValue(env);
    mocks.cookies.mockResolvedValue(store);
  });

  it('fails before accessing cookies if configuration is missing', async () => {
    vi.mocked(settings).mockReturnValue(undefined);

    await expect(authClient()).rejects.toThrow('Missing Supabase configuration');

    expect(mocks.cookies).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it('passes the configured credentials and returns the client', async () => {
    const client = {};

    mocks.create.mockReturnValue(client);

    expect(await authClient()).toBe(client);

    expect(mocks.create).toHaveBeenCalledExactlyOnceWith(
      env.NEXT_PUBLIC_SUPABASE_URL,
      env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      expect.any(Object),
    );
  });

  it.each([false, true])('reads request cookies with readOnly=%s', async (readOnly) => {
    const { getAll } = await adapter(readOnly);
    const values = [{ name: 'session', value: 'current' }];

    store.getAll.mockReturnValue(values);

    expect(await getAll()).toEqual(values);
  });

  it('forwards every write and its options by default', async () => {
    const { setAll } = await adapter();

    await setAll(writes, {});

    expect(store.set).toHaveBeenCalledTimes(2);
    expect(store.set).toHaveBeenNthCalledWith(1, 'session', 'new', writes[0].options);
    expect(store.set).toHaveBeenNthCalledWith(2, 'expired', '', writes[1].options);
  });

  it('skips all writes in read-only mode', async () => {
    const { setAll } = await adapter(true);

    await setAll(writes, {});

    expect(store.set).not.toHaveBeenCalled();
  });
});
