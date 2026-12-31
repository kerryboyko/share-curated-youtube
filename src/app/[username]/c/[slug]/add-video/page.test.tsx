// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { notFound } from 'next/navigation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addVideoToCollection } from '@/video/actions';
import { bob, db, signInAs } from '@tests/testDb';
import { collectionId, seedCollections, videoId } from '@tests/videoFixtures';
import AddVideoPage, { metadata } from './page';

vi.mock('server-only', () => ({}));

vi.mock('@/db', () => import('@tests/testDb'));

vi.mock('next/navigation', () => ({
  notFound: vi.fn<typeof notFound>(),
}));

vi.mock('@/video/actions', () => ({
  addVideoToCollection: vi.fn<typeof addVideoToCollection>(),
}));

const missing = new Error('Not found');

function page(username = 'alice', slug = 'screenwriting') {
  return AddVideoPage({
    params: Promise.resolve({ username, slug }),
  });
}

async function setVisibility(visibility: 'public' | 'private' | 'unlisted') {
  await db.query('UPDATE curation.collections SET visibility = $1 WHERE id = $2', [
    visibility,
    collectionId,
  ]);
}

beforeEach(async () => {
  vi.clearAllMocks();

  vi.mocked(notFound).mockImplementation(() => {
    throw missing;
  });

  vi.mocked(addVideoToCollection).mockResolvedValue('');

  await seedCollections();
});

afterEach(() => {
  cleanup();
});

describe('Add video page', () => {
  it('prevents search engine indexing', () => {
    expect(metadata.robots).toEqual({
      index: false,
      follow: false,
    });
  });

  it('renders the video editor for the collection owner', async () => {
    render(await page());

    expect(screen.getByRole('heading', { name: 'Add a video' })).toBeTruthy();
    expect(screen.getByText('Screenwriting')).toBeTruthy();
    expect(screen.getByLabelText('YouTube URL or video ID')).toBeTruthy();
    expect(screen.getByLabelText('Start time')).toBeTruthy();
    expect(screen.getByLabelText('End time')).toBeTruthy();
    expect(screen.getByLabelText(/Commentary/)).toBeTruthy();
  });

  it.each(['public', 'private', 'unlisted'] as const)(
    'allows the owner to add videos to a %s collection',
    async (visibility) => {
      await setVisibility(visibility);

      render(await page());

      expect(screen.getByRole('button', { name: 'Add video' })).toBeTruthy();
      expect(notFound).not.toHaveBeenCalled();
    },
  );

  it('provides a cancel link to the correct collection', async () => {
    render(await page());

    expect(screen.getByRole('link', { name: 'Cancel' }).getAttribute('href')).toBe(
      '/alice/c/screenwriting',
    );
  });

  it('supplies the correct collection ID to the server action', async () => {
    render(await page());

    fireEvent.change(screen.getByLabelText('YouTube URL or video ID'), {
      target: { value: videoId },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add video' }));
    });

    expect(addVideoToCollection).toHaveBeenCalledExactlyOnceWith(
      collectionId,
      expect.any(FormData),
    );
  });

  it('rejects unknown collections', async () => {
    await expect(page('alice', 'unknown')).rejects.toBe(missing);

    expect(notFound).toHaveBeenCalledTimes(1);
  });

  it('rejects unknown usernames', async () => {
    await expect(page('unknown', 'screenwriting')).rejects.toBe(missing);

    expect(notFound).toHaveBeenCalledTimes(1);
  });

  it.each(['public', 'private', 'unlisted'] as const)(
    'prevents anonymous additions to a %s collection',
    async (visibility) => {
      await setVisibility(visibility);

      signInAs('');

      await expect(page()).rejects.toBe(missing);

      expect(notFound).toHaveBeenCalledTimes(1);
      expect(addVideoToCollection).not.toHaveBeenCalled();
    },
  );

  it.each(['public', 'private', 'unlisted'] as const)(
    'prevents another curator adding videos to a %s collection',
    async (visibility) => {
      await setVisibility(visibility);

      signInAs(bob);

      await expect(page()).rejects.toBe(missing);

      expect(notFound).toHaveBeenCalledTimes(1);
      expect(addVideoToCollection).not.toHaveBeenCalled();
    },
  );
});
