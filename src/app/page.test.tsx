// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { redirect } from 'next/navigation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { settings } from '../config';
import { signIn, signOut } from './actions';
import Home from './page';

type Claims = { email: string };
type Profile = { username: string; onboardingCompletedAt: Date | null };

const mocks = vi.hoisted(() => ({
  getClaims: vi.fn<() => Promise<{ data: { claims: Claims } | null }>>(),
  getCurrentUserProfile: vi.fn<() => Promise<Profile | undefined>>(),
}));

vi.mock('../server', () => ({
  authClient: async () => ({ auth: { getClaims: mocks.getClaims } }),
}));

vi.mock('../profile/queries', () => ({
  getCurrentUserProfile: mocks.getCurrentUserProfile,
}));

vi.mock('../config', () => ({
  settings: vi.fn<typeof settings>(),
}));

vi.mock('next/navigation', () => ({
  redirect: vi.fn<typeof redirect>(),
}));

vi.mock('./actions', () => ({
  signIn: vi.fn<typeof signIn>(),
  signOut: vi.fn<typeof signOut>(),
}));

const redirected = new Error('Redirect');
const user = { email: 'kerry@example.invalid' };

function home(error?: string) {
  return Home({ searchParams: Promise.resolve({ error }) });
}

describe('Home', () => {
  beforeEach(() => {
    vi.resetAllMocks();

    vi.mocked(settings).mockReturnValue({
      NEXT_PUBLIC_SUPABASE_URL: 'https://example.invalid',
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    });

    mocks.getClaims.mockResolvedValue({
      data: { claims: user },
    });

    vi.mocked(redirect).mockImplementation(() => {
      throw redirected;
    });
  });

  afterEach(cleanup);

  /* Normally, with React Testing Library, we'd write:

        render(<Home searchParams={Promise.resolve({})} />);

    Instead, since Home is an asynchronous function returning JSX, we can await it directly and render the resulting React element:

        render(await Home({ searchParams: Promise.resolve({}) }));

    That also allows us to test redirects before attempting to render anything.
    */

  it('shows setup instructions without checking claims when configuration is missing', async () => {
    vi.mocked(settings).mockReturnValue(undefined);

    render(await home());

    expect(screen.getByText(/To enable sign-in/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(mocks.getClaims).not.toHaveBeenCalled();
  });

  it('offers Google sign-in to a visitor without a session', async () => {
    mocks.getClaims.mockResolvedValue({ data: null });

    render(await home());

    expect(screen.getByRole('heading').textContent).toBe('Share a collection of videos.');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(mocks.getCurrentUserProfile).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }));

    expect(signIn).toHaveBeenCalledTimes(1);
    expect(signOut).not.toHaveBeenCalled();
  });

  it.each([
    [null, '/onboarding'],
    [new Date('2026-01-01'), '/kerryann'],
  ] as const)('redirects a user with onboarding date %s to %s', async (date, destination) => {
    mocks.getCurrentUserProfile.mockResolvedValue({
      username: 'kerryann',
      onboardingCompletedAt: date,
    });

    await expect(home()).rejects.toBe(redirected);

    expect(redirect).toHaveBeenCalledExactlyOnceWith(destination);
  });

  it('lets a signed-in user without a profile sign out', async () => {
    mocks.getCurrentUserProfile.mockResolvedValue(undefined);

    render(await home());

    expect(mocks.getCurrentUserProfile).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Signed in as ' + user.email)).toBeTruthy();
    expect(redirect).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(signIn).not.toHaveBeenCalled();
  });

  it('shows a logout error even when the session is still active', async () => {
    render(await home('logout'));

    expect(screen.getByRole('alert').textContent).toBe('Authentication failed. Please try again.');
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy();
    expect(mocks.getCurrentUserProfile).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it('lets a signed-out visitor retry after a failed callback', async () => {
    mocks.getClaims.mockResolvedValue({ data: null });

    render(await home('callback'));

    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeTruthy();
    expect(screen.queryByText(/Signed in as/)).toBeNull();
  });
});
