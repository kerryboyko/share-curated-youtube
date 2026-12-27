import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import { config, settings } from './config';

describe('config', () => {
  it.each([
    ['', false],
    ['sb_secret_fake', false],
    ['sb_publishable_fake', true],
  ])('checks key %s', (key, valid) => {
    expect(
      config.safeParse({
        NEXT_PUBLIC_SUPABASE_URL: 'https://example.invalid',
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key,
      }).success,
    ).toBe(valid);
  });
});

describe('settings', () => {
  const validUrl = 'https://example.supabase.co';
  const validKey = 'sb_publishable_test';

  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', validUrl);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', validKey);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('returns valid Supabase configuration', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', validUrl);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', validKey);

    expect(settings()).toEqual({
      NEXT_PUBLIC_SUPABASE_URL: validUrl,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: validKey,
    });
  });

  it('returns undefined when the URL is missing', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', undefined);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', validKey);

    expect(settings()).toBeUndefined();
  });

  it('returns undefined when the publishable key is missing', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', validUrl);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', undefined);

    expect(settings()).toBeUndefined();
  });

  it('rejects insecure HTTP connections', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://example.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', validKey);

    expect(settings()).toBeUndefined();
  });

  it('rejects malformed URLs', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'not-a-url');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', validKey);

    expect(settings()).toBeUndefined();
  });

  it('rejects secret keys supplied as publishable keys', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', validUrl);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'sb_secret_test');

    expect(settings()).toBeUndefined();
  });

  it('does not expose unrelated environment variables', () => {
    vi.stubEnv('DATABASE_URL', 'private-database-url');
    vi.stubEnv('MIGRATION_DATABASE_URL', 'private-migration-url');

    expect(settings()).toEqual({
      NEXT_PUBLIC_SUPABASE_URL: validUrl,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: validKey,
    });
  });
});
