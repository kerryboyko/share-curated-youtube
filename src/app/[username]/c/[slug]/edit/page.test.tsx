// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { notFound } from 'next/navigation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { alice, bob, db, signInAs } from '@tests/testDb';
import EditCollectionPage from './page';

vi.mock('server-only', () => ({}));

vi.mock('@/db', () => import('@tests/testDb'));

vi.mock('next/navigation', () => ({
  notFound: vi.fn<typeof notFound>(),
}));

interface MockEditorProps {
  username: string;
  collection: {
    id: string;
    title: string;
    slug: string;
    description: string | null;
    visibility: string;
  };
}

vi.mock('@/collection/editor', () => ({
  CollectionEditor: ({ username, collection }: MockEditorProps) => (
    <section>
      <h1>Editing {collection.title}</h1>
      <p>{username}</p>
      <p>{collection.id}</p>
      <p>{collection.slug}</p>
      <p>{collection.description}</p>
      <p>{collection.visibility}</p>
    </section>
  ),
}));

const missing = new Error('Not found');
const collectionId = '20000000-0000-4000-8000-000000000001';

function page(slug: string, username = 'alice') {
  return EditCollectionPage({
    params: Promise.resolve({ username, slug }),
  });
}

beforeEach(async () => {
  vi.clearAllMocks();

  vi.mocked(notFound).mockImplementation(() => {
    throw missing;
  });

  await db.exec(`
    INSERT INTO curation.collections
      (id, owner_id, title, slug, description, visibility)
    VALUES
      (
        '${collectionId}',
        '${alice}',
        'Screenwriting',
        'screenwriting',
        'Writing resources.',
        'public'
      ),
      (
        '20000000-0000-4000-8000-000000000002',
        '${alice}',
        'Documentaries',
        'documentaries',
        NULL,
        'private'
      ),
      (
        '20000000-0000-4000-8000-000000000003',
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

describe('Edit collection page', () => {
  it('passes existing collection details to the editor', async () => {
    render(await page('screenwriting'));

    expect(screen.getByRole('heading').textContent).toBe('Editing Screenwriting');
    expect(screen.getByText('alice')).toBeTruthy();
    expect(screen.getByText(collectionId)).toBeTruthy();
    expect(screen.getByText('screenwriting')).toBeTruthy();
    expect(screen.getByText('Writing resources.')).toBeTruthy();
    expect(screen.getByText('public')).toBeTruthy();
  });

  it.each([
    ['screenwriting', 'public'],
    ['documentaries', 'private'],
    ['work-in-progress', 'unlisted'],
  ])('allows the owner to edit %s', async (slug, visibility) => {
    render(await page(slug));

    expect(screen.getByText(visibility)).toBeTruthy();
    expect(notFound).not.toHaveBeenCalled();
  });

  it.each(['screenwriting', 'documentaries', 'work-in-progress'])(
    'prevents anonymous visitors from editing %s',
    async (slug) => {
      signInAs('');

      await expect(page(slug)).rejects.toBe(missing);

      expect(notFound).toHaveBeenCalledTimes(1);
    },
  );

  it.each(['screenwriting', 'documentaries', 'work-in-progress'])(
    'prevents another curator from editing %s',
    async (slug) => {
      signInAs(bob);

      await expect(page(slug)).rejects.toBe(missing);

      expect(notFound).toHaveBeenCalledTimes(1);
    },
  );

  it('rejects an unknown collection', async () => {
    await expect(page('missing')).rejects.toBe(missing);

    expect(notFound).toHaveBeenCalledTimes(1);
  });

  it('rejects an incorrect curator username', async () => {
    await expect(page('screenwriting', 'bob')).rejects.toBe(missing);

    expect(notFound).toHaveBeenCalledTimes(1);
  });
});
