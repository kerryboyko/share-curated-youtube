import { describe, expect, it } from 'vitest';
import {
  collectionSchema,
  collectionSlugSchema,
  collectionVisibilitySchema,
  generateCollectionSlug,
} from './validation';
import { MARKDOWN_MAX_LENGTH } from '../utils/markdown';

describe('collectionSlugSchema', () => {
  it.each([
    'a',
    '1',
    '1998',
    'new',
    'edit',
    'screenwriting',
    'film-studies',
    'the-art-of-screenwriting',
    'films-of-1998',
    'a'.repeat(100),
  ])('accepts a valid slug (%s)', (slug) => {
    expect(collectionSlugSchema.safeParse(slug).success).toBe(true);
  });

  it.each([
    '',
    '   ',
    '-',
    '-film',
    'film-',
    'film--studies',
    'film studies',
    'film_studies',
    'film.studies',
    'film/studies',
    '../admin',
    'film?query=true',
    'film#section',
    'café',
    'a'.repeat(101),
  ])('rejects an invalid slug (%s)', (slug) => {
    expect(collectionSlugSchema.safeParse(slug).success).toBe(false);
  });

  it('normalizes uppercase characters', () => {
    expect(collectionSlugSchema.parse('Film-Studies')).toBe('film-studies');
  });

  it('removes surrounding whitespace', () => {
    expect(collectionSlugSchema.parse('  film-studies  ')).toBe('film-studies');
  });
});

describe('collectionVisibilitySchema', () => {
  it.each(['public', 'private', 'unlisted'])('accepts %s visibility', (visibility) => {
    expect(collectionVisibilitySchema.safeParse(visibility).success).toBe(true);
  });

  it.each(['', 'hidden', 'PUBLIC', 'friends', null, undefined])(
    'rejects invalid visibility (%s)',
    (visibility) => {
      expect(collectionVisibilitySchema.safeParse(visibility).success).toBe(false);
    },
  );
});

describe('collectionSchema', () => {
  const validCollection = {
    title: 'The Art of Screenwriting',
    slug: 'the-art-of-screenwriting',
    description: 'A collection of screenwriting resources.',
    visibility: 'public',
  };

  it('accepts a valid collection', () => {
    expect(collectionSchema.parse(validCollection)).toEqual(validCollection);
  });

  it('defaults to private visibility and an empty description', () => {
    expect(
      collectionSchema.parse({
        title: 'Screenwriting',
        slug: 'screenwriting',
      }),
    ).toEqual({
      title: 'Screenwriting',
      slug: 'screenwriting',
      description: '',
      visibility: 'private',
    });
  });

  it('trims the title while preserving Markdown whitespace', () => {
    expect(
      collectionSchema.parse({
        ...validCollection,
        title: '  Screenwriting  ',
        description: '  Writing resources.  ',
      }),
    ).toMatchObject({
      title: 'Screenwriting',
      description: '  Writing resources.  ',
    });
  });

  it('preserves internal line breaks in descriptions', () => {
    const description = 'First paragraph.\n\nSecond paragraph.';

    expect(collectionSchema.parse({ ...validCollection, description }).description).toBe(
      description,
    );
  });

  it.each(['', ' ', '\n', '\t'])('rejects empty titles (%s)', (title) => {
    expect(collectionSchema.safeParse({ ...validCollection, title }).success).toBe(false);
  });

  it('accepts a 150-character title', () => {
    expect(collectionSchema.safeParse({ ...validCollection, title: 'a'.repeat(150) }).success).toBe(
      true,
    );
  });

  it('rejects a title exceeding 150 characters', () => {
    expect(collectionSchema.safeParse({ ...validCollection, title: 'a'.repeat(151) }).success).toBe(
      false,
    );
  });

  it('accepts a 5,000-character description', () => {
    expect(
      collectionSchema.safeParse({
        ...validCollection,
        description: 'a'.repeat(MARKDOWN_MAX_LENGTH),
      }).success,
    ).toBe(true);
  });

  it('rejects a description exceeding 5,000 characters', () => {
    expect(
      collectionSchema.safeParse({
        ...validCollection,
        description: 'a'.repeat(MARKDOWN_MAX_LENGTH + 1),
      }).success,
    ).toBe(false);
  });

  it('rejects invalid slugs', () => {
    expect(collectionSchema.safeParse({ ...validCollection, slug: 'bad slug' }).success).toBe(
      false,
    );
  });

  it('rejects invalid visibility', () => {
    expect(collectionSchema.safeParse({ ...validCollection, visibility: 'hidden' }).success).toBe(
      false,
    );
  });

  it('discards an injected owner ID', () => {
    expect(
      collectionSchema.parse({
        ...validCollection,
        ownerId: 'somebody-else',
      }),
    ).toEqual(validCollection);
  });
});

describe('generateCollectionSlug', () => {
  it.each([
    ['Screenwriting', 'screenwriting'],
    ['The Art of Screenwriting', 'the-art-of-screenwriting'],
    ['  Film Studies  ', 'film-studies'],
    ['Film    Studies', 'film-studies'],
    ['Film---Studies', 'film-studies'],
    ['Film & Television', 'film-television'],
    ['Film: An Introduction!', 'film-an-introduction'],
    ['1998', '1998'],
    ["Kerry's Films", 'kerrys-films'],
    ['Sinéad’s Favourite Films', 'sineads-favourite-films'],
    ['Café au Lait', 'cafe-au-lait'],
    ['Tiarna na dTascanna', 'tiarna-na-dtascanna'],
    ['Scannánaíocht', 'scannanaiocht'],
    ['🎬 Film Studies 🎬', 'film-studies'],
    ['', ''],
    ['!!!', ''],
    ['   ', ''],
  ])('generates a slug from "%s"', (title, expected) => {
    expect(generateCollectionSlug(title)).toBe(expected);
  });

  it('limits generated slugs to 100 characters', () => {
    expect(generateCollectionSlug('a'.repeat(150))).toBe('a'.repeat(100));
  });

  it('removes a trailing hyphen introduced by truncation', () => {
    const title = 'a'.repeat(99) + ' films';

    expect(generateCollectionSlug(title)).toBe('a'.repeat(99));
  });
});
