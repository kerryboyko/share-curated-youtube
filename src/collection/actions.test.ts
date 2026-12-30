import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { alice, bob, db, signInAs, suppressCollectionMutation, withDatabase } from '@tests/testDb';

import {
  createCollection,
  deleteCollection,
  isCollectionSlugAvailable,
  updateCollection,
} from './actions';
import { getCollection, getCurrentUserCollections } from './queries';

vi.mock('server-only', () => ({}));

vi.mock('@/db', () => import('@tests/testDb'));

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn<typeof revalidatePath>(),
}));

vi.mock('next/navigation', () => ({
  redirect: vi.fn<typeof redirect>(),
}));

const collectionId = '20000000-0000-4000-8000-000000000001';
const secondCollectionId = '20000000-0000-4000-8000-000000000002';
const missingCollectionId = '20000000-0000-4000-8000-000000000099';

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

    expect(revalidatePath).toHaveBeenCalledWith('/alice');
    expect(revalidatePath).toHaveBeenCalledWith('/alice/collections');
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

describe('updateCollection', () => {
  it('updates a collection without changing its slug', async () => {
    const data = form({
      slug: 'screenwriting',
      title: 'Advanced Screenwriting',
      visibility: 'unlisted',
    });

    await expect(updateCollection(collectionId, 'screenwriting', data)).rejects.toBe(redirected);

    expect(await getCollection('alice', 'screenwriting')).toMatchObject({
      id: collectionId,
      title: 'Advanced Screenwriting',
      description: 'A collection of films.',
      visibility: 'unlisted',
    });

    expect(revalidatePath).toHaveBeenCalledWith('/alice');
    expect(revalidatePath).toHaveBeenCalledWith('/alice/c/screenwriting');
    expect(redirect).toHaveBeenCalledExactlyOnceWith('/alice/c/screenwriting');
  });

  it('clears an existing description', async () => {
    const data = form({
      slug: 'screenwriting',
      description: '',
    });

    await expect(updateCollection(collectionId, 'screenwriting', data)).rejects.toBe(redirected);

    expect((await getCollection('alice', 'screenwriting'))?.description).toBeNull();
  });

  it('changes the slug when explicitly confirmed', async () => {
    const data = form({
      slug: 'Film-Studies',
      confirmed: 'film-studies',
    });

    await expect(updateCollection(collectionId, 'screenwriting', data)).rejects.toBe(redirected);

    expect(await getCollection('alice', 'screenwriting')).toBeUndefined();

    expect(await getCollection('alice', 'film-studies')).toMatchObject({
      id: collectionId,
      slug: 'film-studies',
    });

    expect(revalidatePath).toHaveBeenCalledWith('/alice/c/screenwriting');
    expect(revalidatePath).toHaveBeenCalledWith('/alice/c/film-studies');
    expect(redirect).toHaveBeenCalledExactlyOnceWith('/alice/c/film-studies');
  });

  it.each([undefined, 'incorrect'])(
    'rejects a slug change without matching confirmation (%s)',
    async (confirmation) => {
      const data = form();

      if (confirmation !== undefined) {
        data.set('confirmed', confirmation);
      }

      expect(await updateCollection(collectionId, 'screenwriting', data)).toBe(
        'Confirm the change to your collection URL.',
      );

      expect(await getCollection('alice', 'screenwriting')).toBeDefined();
      expect(revalidatePath).not.toHaveBeenCalled();
      expect(redirect).not.toHaveBeenCalled();
    },
  );

  it('rejects a malformed collection ID before querying', async () => {
    expect(await updateCollection('invalid', 'screenwriting', form())).toBe(
      'Collection not found or you do not have permission to edit it.',
    );

    expect(withDatabase).not.toHaveBeenCalled();
  });

  it('rejects invalid collection data before querying', async () => {
    expect(await updateCollection(collectionId, 'screenwriting', form({ title: '' }))).toBe(
      'Enter a collection title.',
    );

    expect(withDatabase).not.toHaveBeenCalled();
  });

  it('rejects an unknown collection', async () => {
    expect(await updateCollection(missingCollectionId, 'screenwriting', form())).toBe(
      'Collection not found or you do not have permission to edit it.',
    );
  });

  it.each(['', bob])('prevents unauthorized updates (%s)', async (actor) => {
    signInAs(actor);

    expect(await updateCollection(collectionId, 'screenwriting', form())).toBe(
      'Collection not found or you do not have permission to edit it.',
    );

    signInAs(alice);

    expect(await getCollection('alice', 'screenwriting')).toMatchObject({
      title: 'Screenwriting',
      visibility: 'public',
    });

    expect(revalidatePath).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it('rejects a stale slug', async () => {
    expect(await updateCollection(collectionId, 'old-slug', form())).toBe(
      'This collection has changed. Reload the page.',
    );

    expect(redirect).not.toHaveBeenCalled();
  });

  it('rejects a slug already used by another collection', async () => {
    const data = form({
      slug: 'documentaries',
      confirmed: 'documentaries',
    });

    expect(await updateCollection(collectionId, 'screenwriting', data)).toBe(
      'You already have a collection with that URL.',
    );

    expect(await getCollection('alice', 'screenwriting')).toBeDefined();
    expect(redirect).not.toHaveBeenCalled();
  });

  it('ignores a submitted owner ID', async () => {
    const data = form({ slug: 'screenwriting' });

    data.set('ownerId', bob);

    await expect(updateCollection(collectionId, 'screenwriting', data)).rejects.toBe(redirected);

    expect(await getCollection('alice', 'screenwriting')).toMatchObject({
      id: collectionId,
      isOwner: true,
    });
  });

  it('handles unexpected database errors', async () => {
    withDatabase.mockRejectedValueOnce(new Error('Private database details'));

    expect(await updateCollection(collectionId, 'screenwriting', form())).toBe(
      'Could not save your collection. Please try again.',
    );

    expect(revalidatePath).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it('immediately hides a public collection when made private', async () => {
    const data = form({
      slug: 'screenwriting',
      visibility: 'private',
    });

    await expect(updateCollection(collectionId, 'screenwriting', data)).rejects.toBe(redirected);

    signInAs('');

    expect(await getCollection('alice', 'screenwriting')).toBeUndefined();
  });

  it('allows anonymous access when a private collection becomes public', async () => {
    const data = form({
      slug: 'documentaries',
      visibility: 'public',
    });

    await expect(updateCollection(secondCollectionId, 'documentaries', data)).rejects.toBe(
      redirected,
    );

    signInAs('');

    expect(await getCollection('alice', 'documentaries')).toMatchObject({
      visibility: 'public',
      isOwner: false,
    });
  });

  it('allows direct anonymous access when a private collection becomes unlisted', async () => {
    const data = form({
      slug: 'documentaries',
      visibility: 'unlisted',
    });

    await expect(updateCollection(secondCollectionId, 'documentaries', data)).rejects.toBe(
      redirected,
    );

    signInAs('');

    expect(await getCollection('alice', 'documentaries')).toMatchObject({
      visibility: 'unlisted',
      isOwner: false,
    });
  });

  it('reports a stale collection when the database suppresses an update', async () => {
    await suppressCollectionMutation('UPDATE', async () => {
      const data = form({
        slug: 'screenwriting',
        title: 'Advanced Screenwriting',
      });

      expect(await updateCollection(collectionId, 'screenwriting', data)).toBe(
        'This collection has changed. Reload the page.',
      );

      expect(await getCollection('alice', 'screenwriting')).toMatchObject({
        title: 'Screenwriting',
      });

      expect(revalidatePath).not.toHaveBeenCalled();
      expect(redirect).not.toHaveBeenCalled();
    });
  });
});

describe('deleteCollection', () => {
  it('deletes an owned collection with matching confirmation', async () => {
    await expect(deleteCollection(collectionId, 'screenwriting')).rejects.toBe(redirected);

    expect(await getCollection('alice', 'screenwriting')).toBeUndefined();
    expect(await getCollection('alice', 'documentaries')).toBeDefined();

    expect(revalidatePath).toHaveBeenCalledWith('/alice');
    expect(revalidatePath).toHaveBeenCalledWith('/alice/c/screenwriting');
    expect(redirect).toHaveBeenCalledExactlyOnceWith('/alice/collections');
  });

  it('deletes a private collection', async () => {
    await expect(deleteCollection(secondCollectionId, 'documentaries')).rejects.toBe(redirected);

    expect(await getCollection('alice', 'documentaries')).toBeUndefined();
    expect(await getCollection('alice', 'screenwriting')).toBeDefined();
  });

  it.each(['', 'incorrect', 'Screenwriting', ' screenwriting '])(
    'rejects incorrect deletion confirmation (%s)',
    async (confirmation) => {
      expect(await deleteCollection(collectionId, confirmation)).toBe(
        'Enter the collection URL slug to confirm deletion.',
      );

      expect(await getCollection('alice', 'screenwriting')).toBeDefined();
      expect(revalidatePath).not.toHaveBeenCalled();
      expect(redirect).not.toHaveBeenCalled();
    },
  );

  it('rejects a malformed collection ID before querying', async () => {
    expect(await deleteCollection('invalid', 'screenwriting')).toBe(
      'Collection not found or you do not have permission to edit it.',
    );

    expect(withDatabase).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it('rejects an unknown collection', async () => {
    expect(await deleteCollection(missingCollectionId, 'screenwriting')).toBe(
      'Collection not found or you do not have permission to edit it.',
    );

    expect(revalidatePath).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it.each(['', bob])('prevents unauthorized deletion (%s)', async (actor) => {
    signInAs(actor);

    expect(await deleteCollection(collectionId, 'screenwriting')).toBe(
      'Collection not found or you do not have permission to edit it.',
    );

    signInAs(alice);

    expect(await getCollection('alice', 'screenwriting')).toBeDefined();
    expect(revalidatePath).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it('prevents another curator from deleting a private collection', async () => {
    signInAs(bob);

    expect(await deleteCollection(secondCollectionId, 'documentaries')).toBe(
      'Collection not found or you do not have permission to edit it.',
    );

    signInAs(alice);

    expect(await getCollection('alice', 'documentaries')).toBeDefined();
    expect(redirect).not.toHaveBeenCalled();
  });

  it('makes a deleted collection slug available again', async () => {
    expect(await isCollectionSlugAvailable('screenwriting')).toBe(false);

    await expect(deleteCollection(collectionId, 'screenwriting')).rejects.toBe(redirected);

    expect(await isCollectionSlugAvailable('screenwriting')).toBe(true);
  });

  it('rejects a second attempt to delete the same collection', async () => {
    await expect(deleteCollection(collectionId, 'screenwriting')).rejects.toBe(redirected);

    vi.clearAllMocks();

    expect(await deleteCollection(collectionId, 'screenwriting')).toBe(
      'Collection not found or you do not have permission to edit it.',
    );

    expect(revalidatePath).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it('reports a missing collection when the database suppresses deletion', async () => {
    await suppressCollectionMutation('DELETE', async () => {
      expect(await deleteCollection(collectionId, 'screenwriting')).toBe(
        'Collection not found or you do not have permission to edit it.',
      );

      expect(await getCollection('alice', 'screenwriting')).toBeDefined();
      expect(revalidatePath).not.toHaveBeenCalled();
      expect(redirect).not.toHaveBeenCalled();
    });
  });

  it('does not expose unexpected database errors', async () => {
    withDatabase.mockRejectedValueOnce(new Error('Private database details'));

    expect(await deleteCollection(collectionId, 'screenwriting')).toBe(
      'Could not delete your collection. Please try again.',
    );

    expect(revalidatePath).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it('preserves shared videos and other collections commentary when deleting', async () => {
    await db.exec(`
    INSERT INTO curation.videos (youtube_id, title, duration_seconds)
    VALUES ('abcdefghijk', 'Example Video', 600)
    ON CONFLICT (youtube_id) DO NOTHING;

    INSERT INTO curation.collection_videos
      (collection_id, youtube_id, position, commentary, start_seconds, end_seconds)
    VALUES
      (
        '${collectionId}',
        'abcdefghijk',
        0,
        'An example of visual storytelling.',
        30,
        90
      ),
      (
        '${secondCollectionId}',
        'abcdefghijk',
        0,
        'An example of documentary filmmaking.',
        120,
        180
      );
  `);

    await expect(deleteCollection(collectionId, 'screenwriting')).rejects.toBe(redirected);

    const entries = await db.query(`
    SELECT collection_id, commentary, start_seconds, end_seconds
    FROM curation.collection_videos
    WHERE youtube_id = 'abcdefghijk'
  `);

    expect(entries.rows).toEqual([
      {
        collection_id: secondCollectionId,
        commentary: 'An example of documentary filmmaking.',
        start_seconds: 120,
        end_seconds: 180,
      },
    ]);

    const videos = await db.query(`
    SELECT youtube_id
    FROM curation.videos
    WHERE youtube_id = 'abcdefghijk'
  `);

    expect(videos.rows).toEqual([{ youtube_id: 'abcdefghijk' }]);
  });
});
