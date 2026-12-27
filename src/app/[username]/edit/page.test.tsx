// @vitest-environment jsdom

import { cleanup, render } from '@testing-library/react';
import { notFound, redirect } from 'next/navigation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Editor } from '../../../profile/editor';
import type { getCurrentUserProfile } from '../../../profile/queries';
import EditProfile from './page';

type Profile = Pick<
  NonNullable<Awaited<ReturnType<typeof getCurrentUserProfile>>>,
  'username' | 'displayName' | 'bio' | 'onboardingCompletedAt'
>;

const loadProfile = vi.hoisted(() => vi.fn<() => Promise<Profile | undefined>>());

vi.mock('../../../profile/queries', () => ({
  getCurrentUserProfile: loadProfile,
}));

vi.mock('../../../profile/editor', () => ({
  Editor: vi.fn<typeof Editor>(() => <div />),
}));

vi.mock('next/navigation', () => ({
  notFound: vi.fn<typeof notFound>(),
  redirect: vi.fn<typeof redirect>(),
}));

const missing = new Error('Not found');
const redirected = new Error('Redirect');

const profile: Profile = {
  username: 'kerryann',
  displayName: 'Kerry Ann',
  bio: 'Screenwriter',
  onboardingCompletedAt: new Date('2026-01-01'),
};

function editPage(username: string) {
  return EditProfile({ params: Promise.resolve({ username }) });
}

describe('EditProfile', () => {
  beforeEach(() => {
    vi.resetAllMocks();

    loadProfile.mockResolvedValue(profile);

    vi.mocked(notFound).mockImplementation(() => {
      throw missing;
    });

    vi.mocked(redirect).mockImplementation(() => {
      throw redirected;
    });
  });

  afterEach(cleanup);

  it('returns a 404 when there is no current profile', async () => {
    loadProfile.mockResolvedValue(undefined);

    await expect(editPage('kerryann')).rejects.toBe(missing);

    expect(redirect).not.toHaveBeenCalled();
  });

  it.each([profile.onboardingCompletedAt, null])(
    'returns a 404 for another username even with onboarding date %s',
    async (onboardingCompletedAt) => {
      loadProfile.mockResolvedValue({ ...profile, onboardingCompletedAt });

      await expect(editPage('alice')).rejects.toBe(missing);

      expect(redirect).not.toHaveBeenCalled();
    },
  );

  it('redirects an owner with an incomplete profile to onboarding', async () => {
    loadProfile.mockResolvedValue({ ...profile, onboardingCompletedAt: null });

    await expect(editPage('kerryann')).rejects.toBe(redirected);

    expect(redirect).toHaveBeenCalledExactlyOnceWith('/onboarding');
  });

  it('opens the editor with the owner’s current details in edit mode', async () => {
    render(await editPage('kerryann'));

    expect(vi.mocked(Editor).mock.calls[0][0].initial).toEqual({
      username: 'kerryann',
      displayName: 'Kerry Ann',
      bio: 'Screenwriter',
      editing: true,
    });
  });
});
