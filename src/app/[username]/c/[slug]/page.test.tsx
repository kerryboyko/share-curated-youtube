// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { notFound } from 'next/navigation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { alice, bob, db, signInAs } from '@tests/testDb';
import CollectionPage from './page';

vi.mock('server-only', () => ({}));

vi.mock('@/db', () => import('@tests/testDb'));

vi.mock('next/navigation', () => ({
  notFound: vi.fn<typeof notFound>(),
}));

const missing = new Error('Not found');

function page(slug: string, username = 'alice') {
  return CollectionPage({
    params: Promise.resolve({ username, slug }),
  });
}

beforeEach(async () => {
  vi.clearAllMocks();

  vi.mocked(notFound).mockImplementation(() => {
    throw missing;
  });

  await db.exec(`
    UPDATE curation.profiles
    SET display_name = 'Alice Example'
    WHERE id = '${alice}';

    INSERT INTO curation.collections
      (owner_id, title, slug, description, visibility)
    VALUES
      (
        '${alice}',
        'Screenwriting',
        'screenwriting',
        'A collection of **writing resources**.',
        'public'
      ),
      (
        '${alice}',
        'Documentaries',
        'documentaries',
        NULL,
        'private'
      ),
      (
        '${alice}',
        'Work in Progress',
        'work-in-progress',
        NULL,
        'unlisted'
      );
  `);
});

afterEach(() => {
  cleanup();
});

describe('Collection page', () => {
  it('renders the collection title', async () => {
    render(await page('screenwriting'));

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Screenwriting');
  });

  it('links to the curator profile using their display name', async () => {
    render(await page('screenwriting'));

    expect(screen.getByRole('link', { name: 'Alice Example' }).getAttribute('href')).toBe('/alice');
  });

  it('falls back to the username when the display name is missing', async () => {
    await db.exec(`
      UPDATE curation.profiles
      SET display_name = NULL
      WHERE id = '${alice}';
    `);

    render(await page('screenwriting'));

    expect(screen.getByRole('link', { name: 'alice' }).getAttribute('href')).toBe('/alice');
  });

  it('renders formatted collection descriptions', async () => {
    render(await page('screenwriting'));

    expect(screen.getByText('writing resources').tagName).toBe('STRONG');
  });

  it('renders a collection without a description', async () => {
    render(await page('documentaries'));

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Documentaries');
    expect(screen.queryByText('writing resources')).toBeNull();
  });

  it('displays the empty collection message', async () => {
    render(await page('screenwriting'));

    expect(screen.getByText(/doesn't contain any videos yet/)).toBeTruthy();
  });

  it('rejects an unknown collection', async () => {
    await expect(page('missing')).rejects.toBe(missing);

    expect(notFound).toHaveBeenCalledTimes(1);
  });

  it('rejects an unknown curator', async () => {
    await expect(page('screenwriting', 'unknown')).rejects.toBe(missing);

    expect(notFound).toHaveBeenCalledTimes(1);
  });

  it('shows management controls to the owner', async () => {
    render(await page('screenwriting'));

    expect(screen.getByRole('navigation', { name: 'Collection management' })).toBeTruthy();

    expect(screen.getByRole('link', { name: 'Edit collection' }).getAttribute('href')).toBe(
      '/alice/c/screenwriting/edit',
    );

    expect(screen.getByRole('link', { name: 'Add video' }).getAttribute('href')).toBe(
      '/alice/c/screenwriting/add-video',
    );

    expect(screen.getByText('Visibility: public')).toBeTruthy();
  });

  it.each(['', bob])('hides management controls from visitor "%s"', async (actor) => {
    signInAs(actor);

    render(await page('screenwriting'));

    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Edit collection' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Add video' })).toBeNull();
    expect(screen.queryByText(/Visibility:/)).toBeNull();
  });

  it.each(['', bob])('allows visitor "%s" to view public collections', async (actor) => {
    signInAs(actor);

    render(await page('screenwriting'));

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Screenwriting');
  });

  it.each(['', bob])('allows visitor "%s" to view unlisted collections', async (actor) => {
    signInAs(actor);

    render(await page('work-in-progress'));

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Work in Progress');
  });

  it.each(['', bob])('hides private collections from visitor "%s"', async (actor) => {
    signInAs(actor);

    await expect(page('documentaries')).rejects.toBe(missing);

    expect(notFound).toHaveBeenCalledTimes(1);
  });

  it('allows the owner to view private collections', async () => {
    render(await page('documentaries'));

    expect(screen.getByText('Visibility: private')).toBeTruthy();
  });

  it.each(['documentaries', 'work-in-progress'])(
    'discourages search engine indexing of %s',
    async (slug) => {
      render(await page(slug));

      const robots = document.querySelector('meta[name="robots"]');

      expect(robots?.getAttribute('content')).toBe('noindex, nofollow');
    },
  );

  it('permits search engine indexing of public collections', async () => {
    render(await page('screenwriting'));

    expect(document.querySelector('meta[name="robots"]')).toBeNull();
  });

  it('renders videos belonging to the collection', async () => {
    await db.exec(`
    INSERT INTO curation.videos (
      youtube_id,
      title,
      channel_name,
      metadata_fetched_at
    ) VALUES (
      'dQw4w9WgXcQ',
      'Never Gonna Give You Up',
      'Rick Astley',
      now()
    );

    INSERT INTO curation.collection_videos (
      collection_id,
      youtube_id,
      commentary,
      position,
      start_seconds,
      end_seconds
    )
    SELECT
      id,
      'dQw4w9WgXcQ',
      'An important example of **audience expectations**.',
      0,
      30,
      90
    FROM curation.collections
    WHERE slug = 'screenwriting';
  `);

    render(await page('screenwriting'));

    expect(screen.getByRole('heading', { name: 'Never Gonna Give You Up' })).toBeTruthy();

    expect(screen.getByText('Rick Astley')).toBeTruthy();
    expect(screen.getByText('audience expectations').tagName).toBe('STRONG');
    expect(screen.getByText('Suggested segment: 00:30–01:30')).toBeTruthy();
    expect(screen.queryByText(/doesn't contain any videos yet/)).toBeNull();
  });
});
