// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CollectionList } from './list';

const username = 'kerryann';

const screenwriting = {
  id: '20000000-0000-4000-8000-000000000001',
  title: 'Screenwriting',
  slug: 'screenwriting',
  description: 'A collection of **writing resources**.',
  visibility: 'public',
} as const;

const documentaries = {
  id: '20000000-0000-4000-8000-000000000002',
  title: 'Documentaries',
  slug: 'documentaries',
  description: null,
  visibility: 'private',
} as const;

const workInProgress = {
  id: '20000000-0000-4000-8000-000000000003',
  title: 'Work in Progress',
  slug: 'work-in-progress',
  description: null,
  visibility: 'unlisted',
} as const;

afterEach(() => {
  cleanup();
});

describe('Public collection listing', () => {
  it('displays an appropriate empty state', () => {
    render(<CollectionList username={username} collections={[]} />);

    expect(screen.getByText('This curator hasn’t published any collections yet.')).toBeTruthy();
  });

  it('links to the collection', () => {
    render(<CollectionList username={username} collections={[screenwriting]} />);

    expect(screen.getByRole('link', { name: 'Screenwriting' }).getAttribute('href')).toBe(
      '/kerryann/c/screenwriting',
    );
  });

  it('renders formatted collection descriptions', () => {
    render(<CollectionList username={username} collections={[screenwriting]} />);

    expect(screen.getByText('writing resources').tagName).toBe('STRONG');
  });

  it('omits the description disclosure when no description exists', () => {
    render(
      <CollectionList
        username={username}
        collections={[{ ...screenwriting, description: null }]}
      />,
    );

    expect(screen.queryByText('Collection description')).toBeNull();
  });

  it('does not display editing controls', () => {
    render(<CollectionList username={username} collections={[screenwriting]} />);

    expect(screen.queryByText('Edit collection')).toBeNull();
    expect(screen.queryByText(/Visibility:/)).toBeNull();
  });
});

describe('Collection management listing', () => {
  it('displays an appropriate empty state', () => {
    render(<CollectionList username={username} collections={[]} management />);

    expect(screen.getByText('You haven’t created any collections yet.')).toBeTruthy();
  });

  it('displays all supplied collections', () => {
    render(
      <CollectionList
        username={username}
        collections={[screenwriting, documentaries, workInProgress]}
        management
      />,
    );

    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText('Screenwriting')).toBeTruthy();
    expect(screen.getByText('Documentaries')).toBeTruthy();
    expect(screen.getByText('Work in Progress')).toBeTruthy();
  });

  it('displays visibility indicators', () => {
    render(
      <CollectionList
        username={username}
        collections={[screenwriting, documentaries, workInProgress]}
        management
      />,
    );

    expect(screen.getByText('Visibility: public')).toBeTruthy();
    expect(screen.getByText('Visibility: private')).toBeTruthy();
    expect(screen.getByText('Visibility: unlisted')).toBeTruthy();
  });

  it('provides an edit link for each collection', () => {
    render(
      <CollectionList
        username={username}
        collections={[screenwriting, documentaries]}
        management
      />,
    );

    expect(screen.getByRole('link', { name: 'Edit Screenwriting' }).getAttribute('href')).toBe(
      '/kerryann/c/screenwriting/edit',
    );

    expect(screen.getByRole('link', { name: 'Edit Documentaries' }).getAttribute('href')).toBe(
      '/kerryann/c/documentaries/edit',
    );
  });

  it('preserves the ordering supplied by the database', () => {
    render(
      <CollectionList
        username={username}
        collections={[workInProgress, documentaries, screenwriting]}
        management
      />,
    );

    const headings = screen.getAllByRole('heading', { level: 3 });

    expect(headings.map((heading) => heading.textContent)).toEqual([
      'Work in Progress',
      'Documentaries',
      'Screenwriting',
    ]);
  });
});
