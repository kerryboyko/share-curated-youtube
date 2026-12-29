// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createCollection,
  deleteCollection,
  isCollectionSlugAvailable,
  updateCollection,
} from './actions';
import { CollectionEditor } from './editor';

vi.mock('./actions', () => ({
  createCollection: vi.fn<typeof createCollection>(),
  deleteCollection: vi.fn<typeof deleteCollection>(),
  isCollectionSlugAvailable: vi.fn<typeof isCollectionSlugAvailable>(),
  updateCollection: vi.fn<typeof updateCollection>(),
}));

const username = 'kerryann';

const existing = {
  id: '20000000-0000-4000-8000-000000000001',
  title: 'Screenwriting',
  slug: 'screenwriting',
  description: 'A collection of writing resources.',
  visibility: 'public',
} as const;

function title(value: string) {
  fireEvent.change(screen.getByLabelText('Collection title'), {
    target: { value },
  });
}

function slug(value: string) {
  fireEvent.change(screen.getByLabelText('Collection URL'), {
    target: { value },
  });
}

function description(value: string) {
  fireEvent.change(screen.getByLabelText('Collection description (optional)'), {
    target: { value },
  });
}

function visibility(value: string) {
  fireEvent.change(screen.getByLabelText('Visibility'), {
    target: { value },
  });
}

function slugField() {
  return screen.getByLabelText<HTMLInputElement>('Collection URL');
}

function submitButton() {
  return screen.getByRole<HTMLButtonElement>('button', {
    name: /Create collection|Save changes|Saving…/,
  });
}

async function advance(ms = 400) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

async function submit() {
  await act(async () => {
    fireEvent.click(submitButton());
  });
}

function openDeletionForm() {
  fireEvent.click(screen.getByText('Delete collection'));
}

function confirmation(value: string) {
  fireEvent.change(screen.getByLabelText(/Type .* to confirm/), {
    target: { value },
  });
}

function deleteButton() {
  return screen.getByRole<HTMLButtonElement>('button', {
    name: /Permanently delete collection|Deleting…/,
  });
}

async function submitDeletion() {
  await act(async () => {
    fireEvent.click(deleteButton());
  });
}

describe('collection editor', () => {
  beforeEach(() => {
    vi.useFakeTimers();

    vi.mocked(createCollection).mockResolvedValue('');
    vi.mocked(updateCollection).mockResolvedValue('');
    vi.mocked(deleteCollection).mockResolvedValue('');
    vi.mocked(isCollectionSlugAvailable).mockResolvedValue(true);

    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.resetAllMocks();
  });

  describe('Creating a collection', () => {
    it('initializes an empty collection', () => {
      render(<CollectionEditor username={username} />);

      expect(screen.getByRole('heading').textContent).toBe('Create collection');
      expect(screen.getByLabelText<HTMLInputElement>('Collection title').value).toBe('');
      expect(slugField().value).toBe('');
      expect(submitButton().disabled).toBe(true);
    });

    it('defaults to private visibility', () => {
      render(<CollectionEditor username={username} />);

      expect(screen.getByLabelText<HTMLSelectElement>('Visibility').value).toBe('private');
    });

    it('links back to the profile when cancelled', () => {
      render(<CollectionEditor username={username} />);

      expect(screen.getByRole('link', { name: 'Cancel' }).getAttribute('href')).toBe('/kerryann');
    });

    it('does not offer deletion during creation', () => {
      render(<CollectionEditor username={username} />);

      expect(screen.queryByText('Delete collection')).toBeNull();
    });

    it('generates a slug from the collection title', () => {
      render(<CollectionEditor username={username} />);

      title('The Art of Screenwriting!');

      expect(slugField().value).toBe('the-art-of-screenwriting');
      expect(screen.getByText('/kerryann/c/the-art-of-screenwriting')).toBeTruthy();
    });

    it('updates the generated slug as the title changes', () => {
      render(<CollectionEditor username={username} />);

      title('Film');
      expect(slugField().value).toBe('film');

      title('Film Studies');
      expect(slugField().value).toBe('film-studies');
    });

    it('preserves a manually entered slug when the title changes', () => {
      render(<CollectionEditor username={username} />);

      title('Film Studies');
      slug('cinema');
      title('Advanced Film Studies');

      expect(slugField().value).toBe('cinema');
    });

    it('requires a title even when a valid slug has been supplied', () => {
      render(<CollectionEditor username={username} />);

      slug('screenwriting');

      expect(submitButton().disabled).toBe(true);
    });

    it('rejects whitespace-only titles', () => {
      render(<CollectionEditor username={username} />);

      title('   ');
      slug('screenwriting');

      expect(submitButton().disabled).toBe(true);
    });

    it('submits the collection without requesting confirmation', async () => {
      render(<CollectionEditor username={username} />);

      title('Film Studies');
      description('A **collection** of films.');
      visibility('unlisted');

      await submit();

      expect(window.confirm).not.toHaveBeenCalled();
      expect(createCollection).toHaveBeenCalledTimes(1);
      expect(updateCollection).not.toHaveBeenCalled();

      const [data] = vi.mocked(createCollection).mock.calls[0];

      expect(Object.fromEntries(data)).toEqual({
        title: 'Film Studies',
        slug: 'film-studies',
        description: 'A **collection** of films.',
        visibility: 'unlisted',
      });
    });
  });

  describe('Collection slug availability', () => {
    it.each(['invalid slug', '-invalid', 'invalid-', 'two--hyphens', 'a/b'])(
      'rejects invalid slug "%s" before querying',
      async (value) => {
        render(<CollectionEditor username={username} />);

        title('Films');
        slug(value);

        await advance();

        expect(submitButton().disabled).toBe(true);
        expect(isCollectionSlugAvailable).not.toHaveBeenCalled();
        expect(screen.getByText(/Use letters, digits and single hyphens/)).toBeTruthy();
      },
    );

    it('debounces availability checks', async () => {
      render(<CollectionEditor username={username} />);

      title('Film');
      await advance(399);

      title('Film Studies');
      await advance(399);

      expect(isCollectionSlugAvailable).not.toHaveBeenCalled();

      await advance(1);

      expect(isCollectionSlugAvailable).toHaveBeenCalledExactlyOnceWith('film-studies');
      expect(screen.getByText('/kerryann/c/film-studies · Available')).toBeTruthy();
    });

    it('checks the normalized slug', async () => {
      render(<CollectionEditor username={username} />);

      title('Films');
      slug('Film-Studies');

      await advance();

      expect(isCollectionSlugAvailable).toHaveBeenCalledExactlyOnceWith('film-studies');
    });

    it('disables submission when a slug is unavailable', async () => {
      vi.mocked(isCollectionSlugAvailable).mockResolvedValueOnce(false);

      render(<CollectionEditor username={username} />);

      title('Screenwriting');

      await advance();

      expect(screen.getByText('/kerryann/c/screenwriting · Unavailable')).toBeTruthy();
      expect(submitButton().disabled).toBe(true);

      await submit();

      expect(createCollection).not.toHaveBeenCalled();
    });

    it('clears unavailable status when the slug changes', async () => {
      vi.mocked(isCollectionSlugAvailable).mockResolvedValueOnce(false);

      render(<CollectionEditor username={username} />);

      title('Screenwriting');
      await advance();

      expect(submitButton().disabled).toBe(true);

      slug('new-screenwriting');

      expect(screen.queryByText(/Unavailable/)).toBeNull();

      await advance();

      expect(submitButton().disabled).toBe(false);
    });

    it('ignores a late response for a previous slug', async () => {
      const older = Promise.withResolvers<boolean>();

      vi.mocked(isCollectionSlugAvailable).mockReturnValueOnce(older.promise);

      render(<CollectionEditor username={username} />);

      title('First');
      await advance();

      title('Second');
      await advance();

      await act(async () => {
        older.resolve(false);
      });

      expect(screen.getByText('/kerryann/c/second · Available')).toBeTruthy();
      expect(submitButton().disabled).toBe(false);
    });

    it('ignores a late failure for a previous slug', async () => {
      const older = Promise.withResolvers<boolean>();

      vi.mocked(isCollectionSlugAvailable).mockReturnValueOnce(older.promise);

      render(<CollectionEditor username={username} />);

      title('First');
      await advance();

      title('Second');
      await advance();

      await act(async () => {
        older.reject(new Error('Offline'));
      });

      expect(screen.getByText('/kerryann/c/second · Available')).toBeTruthy();
    });

    it('allows submission when availability checking fails', async () => {
      vi.mocked(isCollectionSlugAvailable).mockRejectedValueOnce(new Error('Offline'));

      render(<CollectionEditor username={username} />);

      title('Film Studies');
      await advance();

      expect(submitButton().disabled).toBe(false);

      await submit();

      expect(createCollection).toHaveBeenCalledTimes(1);
    });

    it('cancels a scheduled check when unmounted', async () => {
      const { unmount } = render(<CollectionEditor username={username} />);

      title('Film Studies');
      unmount();

      await advance();

      expect(isCollectionSlugAvailable).not.toHaveBeenCalled();
    });
  });

  describe('Editing a collection', () => {
    it('populates the editor with existing collection data', () => {
      render(<CollectionEditor username={username} collection={existing} />);

      expect(screen.getByRole('heading').textContent).toBe('Edit collection');
      expect(screen.getByLabelText<HTMLInputElement>('Collection title').value).toBe(
        existing.title,
      );
      expect(slugField().value).toBe(existing.slug);
      expect(screen.getByLabelText<HTMLSelectElement>('Visibility').value).toBe(
        existing.visibility,
      );
      expect(
        screen.getByLabelText<HTMLTextAreaElement>('Collection description (optional)').value,
      ).toBe(existing.description);
    });

    it('links back to the collection when cancelled', () => {
      render(<CollectionEditor username={username} collection={existing} />);

      expect(screen.getByRole('link', { name: 'Cancel' }).getAttribute('href')).toBe(
        '/kerryann/c/screenwriting',
      );
    });

    it('preserves the existing slug when the title changes', async () => {
      render(<CollectionEditor username={username} collection={existing} />);

      title('Advanced Screenwriting');

      await advance();

      expect(slugField().value).toBe('screenwriting');
      expect(isCollectionSlugAvailable).not.toHaveBeenCalled();
    });

    it('does not check availability for the original slug', async () => {
      render(<CollectionEditor username={username} collection={existing} />);

      await advance();

      expect(isCollectionSlugAvailable).not.toHaveBeenCalled();
    });

    it('treats a case-only slug edit as unchanged', async () => {
      render(<CollectionEditor username={username} collection={existing} />);

      slug('ScreenWriting');

      await advance();
      await submit();

      expect(isCollectionSlugAvailable).not.toHaveBeenCalled();
      expect(window.confirm).not.toHaveBeenCalled();
      expect(updateCollection).toHaveBeenCalledTimes(1);
    });

    it('updates collection details without requesting rename confirmation', async () => {
      render(<CollectionEditor username={username} collection={existing} />);

      title('Advanced Screenwriting');
      description('Updated **writing** resources.');
      visibility('private');

      await submit();

      expect(window.confirm).not.toHaveBeenCalled();
      expect(createCollection).not.toHaveBeenCalled();
      expect(updateCollection).toHaveBeenCalledTimes(1);

      const [id, previousSlug, data] = vi.mocked(updateCollection).mock.calls[0];

      expect(id).toBe(existing.id);
      expect(previousSlug).toBe(existing.slug);

      expect(Object.fromEntries(data)).toEqual({
        title: 'Advanced Screenwriting',
        slug: 'screenwriting',
        description: 'Updated **writing** resources.',
        visibility: 'private',
      });
    });

    it('warns when changing an existing collection URL', () => {
      render(<CollectionEditor username={username} collection={existing} />);

      slug('writing');

      const warning = screen.getByRole('complementary');

      expect(warning.textContent).toContain('/kerryann/c/screenwriting');
      expect(warning.textContent).toContain('/kerryann/c/writing');
    });

    it('respects cancelled slug changes', async () => {
      vi.mocked(window.confirm).mockReturnValue(false);

      render(<CollectionEditor username={username} collection={existing} />);

      slug('writing');

      await submit();

      expect(window.confirm).toHaveBeenCalledTimes(1);
      expect(updateCollection).not.toHaveBeenCalled();
    });

    it('binds confirmation to the normalized new slug', async () => {
      render(<CollectionEditor username={username} collection={existing} />);

      slug('Advanced-Writing');

      await submit();

      expect(window.confirm).toHaveBeenCalledTimes(1);

      expect(updateCollection).toHaveBeenCalledExactlyOnceWith(
        existing.id,
        existing.slug,
        expect.any(FormData),
      );

      const data = vi.mocked(updateCollection).mock.calls[0][2];

      expect(data.get('confirmed')).toBe('advanced-writing');
    });

    it('handles a null collection description', () => {
      render(
        <CollectionEditor username={username} collection={{ ...existing, description: null }} />,
      );

      expect(
        screen.getByLabelText<HTMLTextAreaElement>('Collection description (optional)').value,
      ).toBe('');
    });
  });

  describe('Collection submission', () => {
    it('displays server errors', async () => {
      vi.mocked(createCollection).mockResolvedValueOnce(
        'You already have a collection with that URL.',
      );

      render(<CollectionEditor username={username} />);

      title('Screenwriting');

      await submit();

      expect(screen.getByRole('alert').textContent).toBe(
        'You already have a collection with that URL.',
      );
    });

    it('clears server errors after the description changes', async () => {
      vi.mocked(createCollection).mockResolvedValueOnce('Could not save your collection.');

      render(<CollectionEditor username={username} />);

      title('Films');

      await submit();

      expect(screen.getByRole('alert')).toBeTruthy();

      description('Updated description');

      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('prevents duplicate submissions while saving', async () => {
      const pending = Promise.withResolvers<string>();

      vi.mocked(createCollection).mockReturnValueOnce(pending.promise);

      render(<CollectionEditor username={username} />);

      title('Films');

      await submit();

      expect(submitButton().disabled).toBe(true);
      expect(submitButton().textContent).toBe('Saving…');

      await submit();

      expect(createCollection).toHaveBeenCalledTimes(1);

      await act(async () => {
        pending.resolve('');
      });

      expect(submitButton().disabled).toBe(false);
    });

    it('rejects direct form submission with invalid input', () => {
      render(<CollectionEditor username={username} />);

      const form = submitButton().form;

      if (form === null) {
        throw new Error('Expected a collection form.');
      }

      fireEvent.submit(form);

      expect(createCollection).not.toHaveBeenCalled();
    });
  });

  describe('Deleting a collection', () => {
    it('disables deletion until the correct slug is entered', () => {
      render(<CollectionEditor username={username} collection={existing} />);

      openDeletionForm();

      expect(deleteButton().disabled).toBe(true);

      confirmation('incorrect');

      expect(deleteButton().disabled).toBe(true);

      confirmation(existing.slug);

      expect(deleteButton().disabled).toBe(false);
    });

    it('requires an exact case-sensitive match', () => {
      render(<CollectionEditor username={username} collection={existing} />);

      openDeletionForm();

      confirmation('Screenwriting');

      expect(deleteButton().disabled).toBe(true);
    });

    it('deletes the confirmed collection', async () => {
      render(<CollectionEditor username={username} collection={existing} />);

      openDeletionForm();
      confirmation(existing.slug);

      await submitDeletion();

      expect(deleteCollection).toHaveBeenCalledExactlyOnceWith(existing.id, existing.slug);

      expect(updateCollection).not.toHaveBeenCalled();
      expect(createCollection).not.toHaveBeenCalled();
    });

    it('displays and clears deletion errors', async () => {
      vi.mocked(deleteCollection).mockResolvedValueOnce('Could not delete your collection.');

      render(<CollectionEditor username={username} collection={existing} />);

      openDeletionForm();
      confirmation(existing.slug);

      await submitDeletion();

      expect(screen.getByRole('alert').textContent).toBe('Could not delete your collection.');

      confirmation('');

      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('prevents duplicate deletion while pending', async () => {
      const pending = Promise.withResolvers<string>();

      vi.mocked(deleteCollection).mockReturnValueOnce(pending.promise);

      render(<CollectionEditor username={username} collection={existing} />);

      openDeletionForm();
      confirmation(existing.slug);

      await submitDeletion();

      expect(deleteButton().disabled).toBe(true);
      expect(deleteButton().textContent).toBe('Deleting…');

      await submitDeletion();

      expect(deleteCollection).toHaveBeenCalledTimes(1);

      await act(async () => {
        pending.resolve('');
      });
    });

    it('rejects direct form submission without confirmation', () => {
      render(<CollectionEditor username={username} collection={existing} />);

      openDeletionForm();

      const form = deleteButton().form;

      if (form === null) {
        throw new Error('Expected a deletion form.');
      }

      fireEvent.submit(form);

      expect(deleteCollection).not.toHaveBeenCalled();
    });
  });
  describe('Concurrent collection operations', () => {
    it('prevents deletion while saving changes', async () => {
      const pending = Promise.withResolvers<string>();

      vi.mocked(updateCollection).mockReturnValueOnce(pending.promise);

      render(<CollectionEditor username={username} collection={existing} />);

      openDeletionForm();
      confirmation(existing.slug);

      expect(deleteButton().disabled).toBe(false);

      await submit();

      expect(submitButton().textContent).toBe('Saving…');
      expect(deleteButton().disabled).toBe(true);
      expect(deleteButton().textContent).toBe('Permanently delete collection');

      await submitDeletion();

      expect(deleteCollection).not.toHaveBeenCalled();

      await act(async () => {
        pending.resolve('');
      });

      expect(deleteButton().disabled).toBe(false);
    });

    it('prevents saving changes while deleting', async () => {
      const pending = Promise.withResolvers<string>();

      vi.mocked(deleteCollection).mockReturnValueOnce(pending.promise);

      render(<CollectionEditor username={username} collection={existing} />);

      openDeletionForm();
      confirmation(existing.slug);

      await submitDeletion();

      expect(deleteButton().textContent).toBe('Deleting…');
      expect(submitButton().disabled).toBe(true);
      expect(submitButton().textContent).toBe('Save changes');

      await submit();

      expect(updateCollection).not.toHaveBeenCalled();

      await act(async () => {
        pending.resolve('');
      });

      expect(submitButton().disabled).toBe(false);
    });
  });
});
