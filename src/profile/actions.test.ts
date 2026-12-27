import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { beforeEach, expect, it, vi } from 'vitest';
import { bob, signInAs, withDatabase } from '../../tests/profileTestDb';
import { isUsernameAvailable, saveProfile } from './actions';
import { getCurrentUserProfile } from './queries';

import { db } from '../../tests/profileTestDb';

vi.mock('server-only', () => ({}));

vi.mock('../db', () => import('../../tests/profileTestDb'));

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn<typeof revalidatePath>(),
}));

vi.mock('next/navigation', () => ({
  redirect: vi.fn<typeof redirect>(),
}));

beforeEach(() => {
  vi.clearAllMocks();

  vi.mocked(redirect).mockImplementation((path) => {
    throw new Error('Redirect to ' + path);
  });
});

function form(username: string, confirmed?: string) {
  const data = new FormData();

  data.set('username', username);
  data.set('displayName', 'Writer');
  data.set('bio', '');

  if (confirmed) {
    data.set('confirmed', confirmed);
  }

  return data;
}

it('returns a stale error when the database updates no rows', async () => {
  await db.exec(`
    CREATE FUNCTION curation.suppress_profile_update()
    RETURNS trigger
    LANGUAGE plpgsql
    AS $$
    BEGIN
      RETURN NULL;
    END;
    $$;

    CREATE TRIGGER suppress_profile_update
    BEFORE UPDATE ON curation.profiles
    FOR EACH ROW
    EXECUTE FUNCTION curation.suppress_profile_update();
  `);

  try {
    const result = await saveProfile('alice', form('alice'));

    expect(result).toBe('Profile changed or session expired. Reload the page.');
    expect(revalidatePath).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  } finally {
    await db.exec(`
      DROP TRIGGER suppress_profile_update ON curation.profiles;
      DROP FUNCTION curation.suppress_profile_update();
    `);
  }
});

it('rejects reserved usernames before querying', async () => {
  expect(await isUsernameAvailable('admin')).toBe(false);
  expect(withDatabase).not.toHaveBeenCalled();
});

it.each([
  ['Alice', true],
  ['BOB', false],
  ['unused', true],
] as const)('checks availability for %s', async (name, expected) => {
  expect(await isUsernameAvailable(name)).toBe(expected);
});

it('rejects invalid profiles before starting a transaction', async () => {
  const data = form('alice');

  data.set('displayName', ' ');

  expect(await saveProfile('alice', data)).toBe('Enter a display name.');
  expect(withDatabase).not.toHaveBeenCalled();
});

it.each(['', bob])('rejects a stale or signed-out edit (%s)', async (id) => {
  signInAs(id);

  expect(await saveProfile('alice', form('alice'))).toBe(
    'Profile changed or session expired. Reload the page.',
  );

  expect(redirect).not.toHaveBeenCalled();
});

it.each([undefined, 'different'])('rejects incorrect confirmation (%s)', async (confirmation) => {
  expect(await saveProfile('alice', form('newname', confirmation))).toBe(
    'Confirm the change to your public URLs.',
  );

  expect((await getCurrentUserProfile())?.username).toBe('alice');
  expect(revalidatePath).not.toHaveBeenCalled();
});

it('completes onboarding without confirmation', async () => {
  signInAs(bob);

  await expect(saveProfile('bob', form('Robert'))).rejects.toThrow('Redirect to /robert');

  expect(await getCurrentUserProfile()).toMatchObject({
    username: 'robert',
    displayName: 'Writer',
    bio: null,
    onboardingCompletedAt: expect.any(Date),
  });

  expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
});

it('preserves the onboarding date on a confirmed rename and reserves the old name', async () => {
  const original = await getCurrentUserProfile();

  await expect(saveProfile('alice', form('Alicia', 'alicia'))).rejects.toThrow(
    'Redirect to /alicia',
  );

  expect(await getCurrentUserProfile()).toMatchObject({
    username: 'alicia',
    onboardingCompletedAt: original.onboardingCompletedAt,
  });

  expect(await isUsernameAvailable('alice')).toBe(true);

  signInAs(bob);

  expect(await isUsernameAvailable('alice')).toBe(false);
});

it('reports a database conflict even if the client skipped its availability check', async () => {
  expect(await saveProfile('alice', form('bob', 'bob'))).toBe('That username is unavailable.');

  expect((await getCurrentUserProfile())?.username).toBe('alice');
  expect(redirect).not.toHaveBeenCalled();
});

it('handles a direct unique violation', async () => {
  withDatabase.mockRejectedValueOnce({ code: '23505' });

  expect(await saveProfile('alice', form('alice'))).toBe('That username is unavailable.');
});

it('does not expose unexpected errors', async () => {
  withDatabase.mockRejectedValueOnce(new Error('private database details'));

  expect(await saveProfile('alice', form('alice'))).toBe(
    'Could not save your profile. Please try again.',
  );

  expect(revalidatePath).not.toHaveBeenCalled();
});

it('saves a non-empty biography without changing the username', async () => {
  const data = form('alice');

  data.set('bio', 'Screenwriter and software engineer based in Ireland.');

  await expect(saveProfile('alice', data)).rejects.toThrow('Redirect to /alice');

  expect(await getCurrentUserProfile()).toMatchObject({
    username: 'alice',
    displayName: 'Writer',
    bio: 'Screenwriter and software engineer based in Ireland.',
  });

  expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
});
