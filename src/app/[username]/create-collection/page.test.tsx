// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { notFound, redirect } from 'next/navigation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bob, signInAs } from '@tests/testDb';
import CreateCollectionPage from './page';

vi.mock('server-only', () => ({}));

vi.mock('@/db', () => import('@tests/testDb'));

vi.mock('next/navigation', () => ({
  notFound: vi.fn<typeof notFound>(),
  redirect: vi.fn<typeof redirect>(),
}));

vi.mock('@/collection/editor', () => ({
  CollectionEditor: ({ username }: { username: string }) => (
    <p>Creating collection for {username}</p>
  ),
}));

const missing = new Error('Not found');
const redirected = new Error('Redirect');

function page(username: string) {
  return CreateCollectionPage({
    params: Promise.resolve({ username }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();

  vi.mocked(notFound).mockImplementation(() => {
    throw missing;
  });

  vi.mocked(redirect).mockImplementation(() => {
    throw redirected;
  });
});

afterEach(() => {
  cleanup();
});

describe('Create collection page', () => {
  it('renders the editor for the authenticated owner', async () => {
    render(await page('alice'));

    expect(screen.getByText('Creating collection for alice')).toBeTruthy();
    expect(notFound).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it('rejects anonymous visitors', async () => {
    signInAs('');

    await expect(page('alice')).rejects.toBe(missing);

    expect(notFound).toHaveBeenCalledTimes(1);
  });

  it('rejects another authenticated user', async () => {
    signInAs(bob);

    await expect(page('alice')).rejects.toBe(missing);

    expect(notFound).toHaveBeenCalledTimes(1);
  });

  it('rejects a username that does not exist', async () => {
    await expect(page('unknown')).rejects.toBe(missing);

    expect(notFound).toHaveBeenCalledTimes(1);
  });

  it('redirects an owner with incomplete onboarding', async () => {
    signInAs(bob);

    await expect(page('bob')).rejects.toBe(redirected);

    expect(redirect).toHaveBeenCalledExactlyOnceWith('/onboarding');
  });
});
