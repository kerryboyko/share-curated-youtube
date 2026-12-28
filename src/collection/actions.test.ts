import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { alice, bob, db, signInAs, withDatabase } from '../../tests/testDb';
import { createCollection, isCollectionSlugAvailable } from './actions';
import { getCollection, getCurrentUserCollections } from './queries';

vi.mock('server-only', () => ({}));

vi.mock('../db', () => import('../../tests/testDb'));

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn<typeof revalidatePath>(),
}));

vi.mock('next/navigation', () => ({
  redirect: vi.fn<typeof redirect>(),
}));

const collectionId = '20000000-0000-4000-8000-000000000001';
const secondCollectionId = '20000000-0000-4000-8000-000000000002';

const redirected = new Error('Redirect');

interface CollectionInput {
  title?: string;
  slug?: string;
  description?: string;
  visibility?: string;
  confirmed?: string;
}

function form(overrides: CollectionInput = {}): FormData {
  const data = new FormData();

  data.set('title', overrides.title ?? 'Film Studies');
  data.set('slug', overrides.slug ?? 'film-studies');
  data.set('description', overrides.description ?? 'A collection of films.');
  data.set('visibility', overrides.visibility ?? 'private');

  if (overrides.confirmed !== undefined) {
    data.set('confirmed', overrides.confirmed);
  }

  return data;
}

beforeEach(async () => {
  vi.clearAllMocks();

  vi.mocked(redirect).mockImplementation(() => {
    throw redirected;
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
        '${secondCollectionId}',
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
      ),
      (
        '20000000-0000-4000-8000-000000000004',
        '${bob}',
        'Personal',
        'personal',
        NULL,
        'private'
      );
  `);
});

describe('isCollectionSlugAvailable', () => {
  it('accepts an unused slug', async () => {
    expect(await isCollectionSlugAvailable('film-studies')).toBe(true);
  });

  it.each(['screenwriting', 'work-in-progress', 'documentaries'])(
    'rejects an existing slug regardless of visibility (%s)',
    async (slug) => {
      expect(await isCollectionSlugAvailable(slug)).toBe(false);
    },
  );

  it('normalizes the slug before checking availability', async () => {
    expect(await isCollectionSlugAvailable('  ScreenWriting  ')).toBe(false);
  });

  it('allows different curators to use the same slug', async () => {
    await db.exec(`
      UPDATE curation.profiles
      SET onboarding_completed_at = now()
      WHERE id = '${bob}';
    `);

    signInAs(bob);

    expect(await isCollectionSlugAvailable('screenwriting')).toBe(true);
  });

  it('allows a slug used by another curator for a private collection', async () => {
    expect(await isCollectionSlugAvailable('personal')).toBe(true);
  });

  it('rejects anonymous availability checks', async () => {
    signInAs('');

    expect(await isCollectionSlugAvailable('film-studies')).toBe(false);
  });

  it('rejects availability checks before onboarding is complete', async () => {
    signInAs(bob);

    expect(await isCollectionSlugAvailable('film-studies')).toBe(false);
  });

  it.each(['', 'invalid slug', '../admin', '-invalid', 'a'.repeat(101)])(
    'rejects invalid slugs before querying the database (%s)',
    async (slug) => {
      expect(await isCollectionSlugAvailable(slug)).toBe(false);
      expect(withDatabase).not.toHaveBeenCalled();
    },
  );
});

describe('createCollection', () => {
  it('creates a collection belonging to the authenticated user', async () => {
    await expect(createCollection(form())).rejects.toBe(redirected);

    expect(await getCollection('alice', 'film-studies')).toMatchObject({
      title: 'Film Studies',
      slug: 'film-studies',
      description: 'A collection of films.',
      visibility: 'private',
      isOwner: true,
    });

    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith('/alice');
    expect(redirect).toHaveBeenCalledExactlyOnceWith('/alice/c/film-studies');
  });

  it('defaults to private visibility', async () => {
    const data = form();

    data.delete('visibility');

    await expect(createCollection(data)).rejects.toBe(redirected);

    expect(await getCollection('alice', 'film-studies')).toMatchObject({
      visibility: 'private',
    });
  });

  it.each(['public', 'private', 'unlisted'])(
    'creates a collection with %s visibility',
    async (visibility) => {
      await expect(createCollection(form({ visibility }))).rejects.toBe(redirected);

      expect(await getCollection('alice', 'film-studies')).toMatchObject({
        visibility,
      });
    },
  );

  it('stores an empty description as null', async () => {
    await expect(createCollection(form({ description: '' }))).rejects.toBe(redirected);

    expect((await getCollection('alice', 'film-studies'))?.description).toBeNull();
  });

  it('normalizes the slug before saving and redirecting', async () => {
    await expect(createCollection(form({ slug: 'Film-Studies' }))).rejects.toBe(redirected);

    expect(redirect).toHaveBeenCalledExactlyOnceWith('/alice/c/film-studies');
  });

  it('ignores a submitted owner ID', async () => {
    const data = form();

    data.set('ownerId', bob);

    await expect(createCollection(data)).rejects.toBe(redirected);

    expect(await getCollection('alice', 'film-studies')).toMatchObject({
      isOwner: true,
    });

    signInAs(bob);

    expect(await getCollection('bob', 'film-studies')).toBeUndefined();
  });

  it('rejects invalid input before opening a transaction', async () => {
    expect(await createCollection(form({ title: '' }))).toBe('Enter a collection title.');

    expect(withDatabase).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it.each(['', bob])('rejects anonymous or incomplete accounts (%s)', async (actor) => {
    signInAs(actor);

    expect(await createCollection(form())).toBe('Please sign in and complete your profile.');

    expect(revalidatePath).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it('rejects duplicate slugs belonging to the same owner', async () => {
    expect(await createCollection(form({ slug: 'screenwriting' }))).toBe(
      'You already have a collection with that URL.',
    );

    expect(await getCurrentUserCollections()).toHaveLength(3);
    expect(redirect).not.toHaveBeenCalled();
  });

  it('allows different owners to use the same slug', async () => {
    await db.exec(`
      UPDATE curation.profiles
      SET onboarding_completed_at = now()
      WHERE id = '${bob}';
    `);

    signInAs(bob);

    await expect(createCollection(form({ slug: 'screenwriting' }))).rejects.toBe(redirected);

    expect(redirect).toHaveBeenCalledExactlyOnceWith('/bob/c/screenwriting');
  });

  it('handles a direct unique constraint violation', async () => {
    withDatabase.mockRejectedValueOnce({ code: '23505' });

    expect(await createCollection(form())).toBe('You already have a collection with that URL.');
  });

  it('does not expose unexpected database errors', async () => {
    withDatabase.mockRejectedValueOnce(new Error('Private database details'));

    expect(await createCollection(form())).toBe(
      'Could not save your collection. Please try again.',
    );

    expect(revalidatePath).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });
});
