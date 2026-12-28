import { beforeEach, describe, expect, it, vi } from 'vitest';
import { alice, bob, db, signInAs, withDatabase } from '../../tests/testDb';
import { getCollection, getCurrentUserCollections, getPublicCollections } from './queries';

vi.mock('server-only', () => ({}));

vi.mock('../db', () => import('../../tests/testDb'));

beforeEach(async () => {
  vi.clearAllMocks();

  await db.exec(`
    UPDATE curation.profiles
    SET onboarding_completed_at = now()
    WHERE id = '${bob}';

    INSERT INTO curation.collections
      (owner_id, title, slug, description, visibility, created_at, updated_at)
    VALUES
      (
        '${alice}',
        'Screenwriting',
        'screenwriting',
        'Screenwriting resources.',
        'public',
        '2026-01-01',
        '2026-01-04'
      ),
      (
        '${alice}',
        'Film Studies',
        'film-studies',
        NULL,
        'public',
        '2026-01-02',
        '2026-01-02'
      ),
      (
        '${alice}',
        'Work in Progress',
        'work-in-progress',
        NULL,
        'unlisted',
        '2026-01-03',
        '2026-01-03'
      ),
      (
        '${alice}',
        'Private Notes',
        'private-notes',
        NULL,
        'private',
        '2026-01-04',
        '2026-01-01'
      ),
      (
        '${bob}',
        'Music',
        'music',
        NULL,
        'public',
        '2026-01-01',
        '2026-01-01'
      ),
      (
        '${bob}',
        'Personal',
        'personal',
        NULL,
        'private',
        '2026-01-02',
        '2026-01-02'
      );
  `);
});

describe('getCollection', () => {
  it('returns collection details for its owner', async () => {
    const collection = await getCollection('alice', 'screenwriting');

    expect(collection).toMatchObject({
      username: 'alice',
      title: 'Screenwriting',
      slug: 'screenwriting',
      description: 'Screenwriting resources.',
      visibility: 'public',
      isOwner: true,
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date),
    });
  });

  it('passes the requested collection route to the database', async () => {
    await getCollection('alice', 'screenwriting');

    expect(withDatabase).toHaveBeenCalledExactlyOnceWith(expect.any(Function), {
      username: 'alice',
      slug: 'screenwriting',
    });
  });

  it.each([
    ['anonymous visitor', ''],
    ['another user', bob],
  ])('allows an %s to view a public collection', async (_, actor) => {
    signInAs(actor);

    expect(await getCollection('alice', 'screenwriting')).toMatchObject({
      title: 'Screenwriting',
      visibility: 'public',
      isOwner: false,
    });
  });

  it.each([
    ['anonymous visitor', ''],
    ['another user', bob],
  ])('allows direct access to an unlisted collection for %s', async (_, actor) => {
    signInAs(actor);

    expect(await getCollection('alice', 'work-in-progress')).toMatchObject({
      title: 'Work in Progress',
      visibility: 'unlisted',
      isOwner: false,
    });
  });

  it.each([
    ['anonymous visitor', ''],
    ['another user', bob],
  ])('hides private collections from %s', async (_, actor) => {
    signInAs(actor);

    expect(await getCollection('alice', 'private-notes')).toBeUndefined();
  });

  it.each(['screenwriting', 'work-in-progress', 'private-notes'])(
    'allows the owner to retrieve %s',
    async (slug) => {
      expect(await getCollection('alice', slug)).toMatchObject({
        slug,
        isOwner: true,
      });
    },
  );

  it('returns undefined for a missing collection', async () => {
    expect(await getCollection('alice', 'missing')).toBeUndefined();
  });

  it('returns undefined for a missing curator', async () => {
    expect(await getCollection('charlie', 'screenwriting')).toBeUndefined();
  });

  it('does not retrieve a collection belonging to a different curator', async () => {
    expect(await getCollection('bob', 'screenwriting')).toBeUndefined();
  });

  it('does not expose the owner ID', async () => {
    const collection = await getCollection('alice', 'screenwriting');

    expect(collection).not.toHaveProperty('ownerId');
  });

  it('preserves a null description', async () => {
    const collection = await getCollection('alice', 'film-studies');

    expect(collection?.description).toBeNull();
  });
});

describe('getPublicCollections', () => {
  it.each([
    ['the owner', alice],
    ['another user', bob],
    ['an anonymous visitor', ''],
  ])('returns only public collections for %s', async (_, actor) => {
    signInAs(actor);

    const collections = await getPublicCollections('alice');

    expect(collections.map(({ slug }) => slug)).toEqual(['film-studies', 'screenwriting']);
  });

  it('returns public collections belonging only to the requested curator', async () => {
    const collections = await getPublicCollections('bob');

    expect(collections.map(({ slug }) => slug)).toEqual(['music']);
  });

  it('returns an empty array for an unknown curator', async () => {
    expect(await getPublicCollections('charlie')).toEqual([]);
  });

  it('does not pass a direct collection route to the database', async () => {
    await getPublicCollections('alice');

    expect(withDatabase).toHaveBeenCalledExactlyOnceWith(expect.any(Function));
  });

  it('does not include a previously visited unlisted collection', async () => {
    signInAs('');

    await getCollection('alice', 'work-in-progress');

    const collections = await getPublicCollections('alice');

    expect(collections.map(({ slug }) => slug)).not.toContain('work-in-progress');
  });
});

describe('getCurrentUserCollections', () => {
  it('returns all owned collections ordered by most recently updated', async () => {
    const collections = await getCurrentUserCollections();

    expect(collections.map(({ slug }) => slug)).toEqual([
      'screenwriting',
      'work-in-progress',
      'film-studies',
      'private-notes',
    ]);
  });

  it('includes public, private and unlisted collections', async () => {
    const collections = await getCurrentUserCollections();

    expect(collections.map(({ visibility }) => visibility)).toEqual([
      'public',
      'unlisted',
      'public',
      'private',
    ]);
  });

  it('does not include collections owned by another user', async () => {
    signInAs(bob);

    const collections = await getCurrentUserCollections();

    expect(collections.map(({ slug }) => slug)).toEqual(['personal', 'music']);
  });

  it('returns an empty array for an anonymous visitor', async () => {
    signInAs('');

    expect(await getCurrentUserCollections()).toEqual([]);
  });

  it('returns an empty array for a curator without collections', async () => {
    await db.exec(`DELETE FROM curation.collections WHERE owner_id = '${alice}'`);

    expect(await getCurrentUserCollections()).toEqual([]);
  });
});
