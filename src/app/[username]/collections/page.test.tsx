// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { notFound, redirect } from 'next/navigation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { alice, bob, db, signInAs } from '@tests/testDb';
import CollectionManagementPage from './page';

vi.mock('server-only', () => ({}));

vi.mock('@/db', () => import('@tests/testDb'));

vi.mock('next/navigation', () => ({
  notFound: vi.fn<typeof notFound>(),
  redirect: vi.fn<typeof redirect>(),
}));

const missing = new Error('Not found');
const redirected = new Error('Redirect');

function page(username: string) {
  return CollectionManagementPage({
    params: Promise.resolve({ username }),
  });
}

beforeEach(async () => {
  vi.clearAllMocks();

  vi.mocked(notFound).mockImplementation(() => {
    throw missing;
  });

  vi.mocked(redirect).mockImplementation(() => {
    throw redirected;
  });

  await db.exec(`
    INSERT INTO curation.collections
      (owner_id, title, slug, visibility)
    VALUES
      ('${alice}', 'Screenwriting', 'screenwriting', 'public'),
      ('${alice}', 'Documentaries', 'documentaries', 'private'),
      ('${alice}', 'Work in Progress', 'work-in-progress', 'unlisted'),
      ('${bob}', 'Music', 'music', 'public');
  `);
});

afterEach(() => {
  cleanup();
});

describe('Collection management page', () => {
  it('renders the management page for the owner', async () => {
    render(await page('alice'));

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Manage collections');
  });

  it('displays collections of every visibility', async () => {
    render(await page('alice'));

    expect(screen.getByText('Screenwriting')).toBeTruthy();
    expect(screen.getByText('Documentaries')).toBeTruthy();
    expect(screen.getByText('Work in Progress')).toBeTruthy();
  });

  it('excludes collections belonging to other curators', async () => {
    render(await page('alice'));

    expect(screen.queryByText('Music')).toBeNull();
  });

  it('links to collection creation', async () => {
    render(await page('alice'));

    expect(screen.getByRole('link', { name: 'Create collection' }).getAttribute('href')).toBe(
      '/alice/create-collection',
    );
  });

  it('links back to the public profile', async () => {
    render(await page('alice'));

    expect(screen.getByRole('link', { name: 'View profile' }).getAttribute('href')).toBe('/alice');
  });

  it('rejects anonymous visitors', async () => {
    signInAs('');

    await expect(page('alice')).rejects.toBe(missing);
  });

  it('rejects other authenticated users', async () => {
    signInAs(bob);

    await expect(page('alice')).rejects.toBe(missing);
  });

  it('rejects an unknown username', async () => {
    await expect(page('unknown')).rejects.toBe(missing);
  });

  it('redirects an owner with incomplete onboarding', async () => {
    signInAs(bob);

    await expect(page('bob')).rejects.toBe(redirected);

    expect(redirect).toHaveBeenCalledExactlyOnceWith('/onboarding');
  });

  it('handles an owner without collections', async () => {
    await db.exec(`
      DELETE FROM curation.collections
      WHERE owner_id = '${alice}';
    `);

    render(await page('alice'));

    expect(screen.getByText('You haven’t created any collections yet.')).toBeTruthy();
  });
});
