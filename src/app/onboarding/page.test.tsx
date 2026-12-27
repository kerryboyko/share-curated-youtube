// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { redirect } from 'next/navigation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Editor } from '../../profile/editor';
import type { getCurrentUserProfile } from '../../profile/queries';
import { signOut } from '../actions';
import Onboarding from './page';

type Profile = Pick<
  NonNullable<Awaited<ReturnType<typeof getCurrentUserProfile>>>,
  'username' | 'displayName' | 'bio' | 'onboardingCompletedAt'
>;

const loadProfile = vi.hoisted(() => vi.fn<() => Promise<Profile | undefined>>());

vi.mock('../../profile/queries', () => ({
  getCurrentUserProfile: loadProfile,
}));

vi.mock('../../profile/editor', () => ({
  Editor: vi.fn<typeof Editor>(() => <div />),
}));

vi.mock('../actions', () => ({
  signOut: vi.fn<typeof signOut>(),
}));

vi.mock('next/navigation', () => ({
  redirect: vi.fn<typeof redirect>(),
}));

const redirected = new Error('Redirect');

const profile: Profile = {
  username: 'kerryann',
  displayName: 'Kerry Ann',
  bio: 'Screenwriter',
  onboardingCompletedAt: null,
};

describe('Onboarding', () => {
  beforeEach(() => {
    vi.resetAllMocks();

    loadProfile.mockResolvedValue(profile);

    vi.mocked(redirect).mockImplementation(() => {
      throw redirected;
    });
  });

  afterEach(cleanup);

  it('redirects to the profile error page when no profile exists', async () => {
    loadProfile.mockResolvedValue(undefined);

    await expect(Onboarding()).rejects.toBe(redirected);

    expect(redirect).toHaveBeenCalledExactlyOnceWith('/?error=profile');
  });

  it('redirects an onboarded user to their public profile', async () => {
    loadProfile.mockResolvedValue({
      ...profile,
      onboardingCompletedAt: new Date('2026-01-01'),
    });

    await expect(Onboarding()).rejects.toBe(redirected);

    expect(redirect).toHaveBeenCalledExactlyOnceWith('/kerryann');
  });

  it.each([
    { username: 'user-123', displayName: null, bio: null },
    { username: 'kerryann', displayName: 'Kerry Ann', bio: 'Screenwriter' },
  ])('opens the editor in onboarding mode for $username', async (initial) => {
    loadProfile.mockResolvedValue({
      ...initial,
      onboardingCompletedAt: null,
    });

    render(await Onboarding());

    expect(redirect).not.toHaveBeenCalled();

    expect(vi.mocked(Editor).mock.calls[0][0].initial).toEqual({
      ...initial,
      editing: false,
    });
  });

  it('lets the user sign out before completing onboarding', async () => {
    render(await Onboarding());

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));

    expect(signOut).toHaveBeenCalledTimes(1);
  });
});
