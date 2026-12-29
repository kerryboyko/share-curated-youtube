'use client';

import {
  type ChangeEventHandler,
  type SubmitEventHandler,
  type TransitionStartFunction,
  useCallback,
  useEffect,
  useState,
  useTransition,
} from 'react';

import { MarkdownEditor } from '../components/Markdown/Editor';

import {
  createCollection,
  deleteCollection,
  isCollectionSlugAvailable,
  updateCollection,
} from './actions';

import {
  collectionSlugSchema,
  generateCollectionSlug,
  type CollectionVisibility,
} from './validation';

interface CollectionData {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  visibility: CollectionVisibility;
}

interface CollectionEditorProps {
  username: string;
  collection?: CollectionData;
}

interface AvailabilityResult {
  slug: string;
  available: boolean;
}

interface EditorState {
  title: string;
  slug: string;
  description: string;
  candidate: string | undefined;
  slugChanged: boolean;
  slugError: string;
  availability: boolean | undefined;
  saving: boolean;
  deleting: boolean;
  busy: boolean;
  startDeletion: TransitionStartFunction;
  error: string;
  handleTitleChange: ChangeEventHandler<HTMLInputElement>;
  handleSlugChange: ChangeEventHandler<HTMLInputElement>;
  handleDescriptionChange: (value: string) => void;
  handleSubmit: SubmitEventHandler<HTMLFormElement>;
}

function useCollectionEditor(collection?: CollectionData): EditorState {
  const [title, setTitle] = useState(collection?.title ?? '');
  const [slug, setSlug] = useState(collection?.slug ?? '');
  const [description, setDescription] = useState(collection?.description ?? '');
  const [manualSlug, setManualSlug] = useState(collection !== undefined);
  const [result, setResult] = useState<AvailabilityResult>();
  const [error, setError] = useState('');
  const [saving, startSaving] = useTransition();
  const [deleting, startDeletion] = useTransition();
  const busy = saving || deleting;
  const parsed = collectionSlugSchema.safeParse(slug);
  const candidate = parsed.data;

  const slugChanged =
    collection !== undefined && candidate !== undefined && candidate !== collection.slug;

  const slugToCheck = candidate !== undefined && candidate !== collection?.slug ? candidate : '';

  const slugError = slug !== '' && !parsed.success ? parsed.error.issues[0].message : '';

  const availability = result?.slug === slugToCheck ? result.available : undefined;

  useEffect(() => {
    if (slugToCheck === '') {
      return;
    }

    let active = true;

    const timer = setTimeout(() => {
      isCollectionSlugAvailable(slugToCheck)
        .then((available) => {
          if (active) {
            setResult({ slug: slugToCheck, available });
          }
        })
        .catch(() => {
          if (active) {
            setResult(undefined);
          }
        });
    }, 400);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [slugToCheck]);

  const handleTitleChange = useCallback<ChangeEventHandler<HTMLInputElement>>(
    (event) => {
      const value = event.currentTarget.value;

      setTitle(value);
      setError('');

      if (!manualSlug) {
        setSlug(generateCollectionSlug(value));
      }
    },
    [manualSlug],
  );

  const handleSlugChange = useCallback<ChangeEventHandler<HTMLInputElement>>((event) => {
    setSlug(event.currentTarget.value);
    setManualSlug(true);
    setError('');
  }, []);

  const handleDescriptionChange = useCallback((value: string) => {
    setDescription(value);
    setError('');
  }, []);

  const handleSubmit = useCallback<SubmitEventHandler<HTMLFormElement>>(
    (event) => {
      event.preventDefault();

      if (busy || candidate === undefined || availability === false || title.trim() === '') {
        return;
      }

      const data = new FormData(event.currentTarget);

      if (slugChanged) {
        const confirmed = window.confirm(
          `Change the collection URL to "${candidate}"? ` +
            'Existing links will stop working. Your videos and commentary will be preserved.',
        );

        if (!confirmed) {
          return;
        }

        data.set('confirmed', candidate);
      }

      startSaving(async () => {
        if (collection === undefined) {
          setError(await createCollection(data));
        } else {
          setError(await updateCollection(collection.id, collection.slug, data));
        }
      });
    },
    [availability, busy, candidate, collection, slugChanged, title, startSaving],
  );

  return {
    title,
    slug,
    description,
    candidate,
    slugChanged,
    slugError,
    availability,
    saving,
    deleting,
    busy,
    startDeletion,
    error,
    handleTitleChange,
    handleSlugChange,
    handleDescriptionChange,
    handleSubmit,
  };
}

interface DeleteCollectionProps {
  collection: CollectionData;
  busy: boolean;
  deleting: boolean;
  startDeletion: TransitionStartFunction;
}
function DeleteCollection({ collection, busy, deleting, startDeletion }: DeleteCollectionProps) {
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = useCallback<SubmitEventHandler<HTMLFormElement>>(
    (event) => {
      event.preventDefault();

      if (busy || confirmation !== collection.slug) {
        return;
      }

      startDeletion(async () => {
        setError(await deleteCollection(collection.id, confirmation));
      });
    },
    [busy, collection.id, collection.slug, confirmation, startDeletion],
  );
  return (
    <details>
      <summary>Delete collection</summary>

      <form onSubmit={handleSubmit}>
        <p>
          Permanently delete <strong>{collection.title}</strong> and all commentary associated with
          this collection.
        </p>

        <p>
          Videos and commentary in your other collections will be unaffected. This action cannot be
          undone.
        </p>

        <label>
          Type <strong>{collection.slug}</strong> to confirm
          <input
            name="confirmation"
            value={confirmation}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            onChange={(event) => {
              setConfirmation(event.currentTarget.value);
              setError('');
            }}
          />
        </label>

        {error !== '' ? <p role="alert">{error}</p> : null}

        <button type="submit" disabled={busy || confirmation !== collection.slug}>
          {deleting ? 'Deleting…' : 'Permanently delete collection'}
        </button>
      </form>
    </details>
  );
}

export function CollectionEditor({ username, collection }: CollectionEditorProps) {
  const {
    title,
    slug,
    description,
    candidate,
    slugChanged,
    slugError,
    availability,
    saving,
    deleting,
    busy,
    startDeletion,
    error,
    handleTitleChange,
    handleSlugChange,
    handleDescriptionChange,
    handleSubmit,
  } = useCollectionEditor(collection);

  const editing = collection !== undefined;

  const cancelUrl = editing ? `/${username}/c/${collection.slug}` : `/${username}`;

  const submitDisabled =
    busy || title.trim() === '' || candidate === undefined || availability === false;

  return (
    <>
      <h1>{editing ? 'Edit collection' : 'Create collection'}</h1>
      <form onSubmit={handleSubmit}>
        <label>
          Collection title
          <input name="title" required maxLength={150} value={title} onChange={handleTitleChange} />
        </label>

        <label>
          Collection URL
          <input
            name="slug"
            required
            maxLength={100}
            autoCapitalize="none"
            spellCheck={false}
            value={slug}
            onChange={handleSlugChange}
          />
        </label>

        <small aria-live="polite">
          {slugError !== ''
            ? slugError
            : candidate !== undefined
              ? `/${username}/c/${candidate}`
              : 'Use letters, digits and hyphens.'}

          {availability !== undefined ? (availability ? ' · Available' : ' · Unavailable') : null}
        </small>

        {slugChanged ? (
          <aside>
            Your collection will move from{' '}
            <b>
              /{username}/c/{collection?.slug}
            </b>{' '}
            to{' '}
            <b>
              /{username}/c/{candidate}
            </b>
            . Old links won’t redirect.
          </aside>
        ) : null}

        <label>
          Visibility
          <select name="visibility" defaultValue={collection?.visibility ?? 'private'}>
            <option value="private">Private — only you</option>
            <option value="unlisted">Unlisted — anyone with the link</option>
            <option value="public">Public — listed on your profile</option>
          </select>
        </label>

        <MarkdownEditor
          name="description"
          label="Collection description (optional)"
          value={description}
          onChange={handleDescriptionChange}
        />

        {error !== '' ? <p role="alert">{error}</p> : null}

        <button type="submit" disabled={submitDisabled}>
          {saving ? 'Saving…' : editing ? 'Save changes' : 'Create collection'}
        </button>

        <a href={cancelUrl}>Cancel</a>
      </form>
      {collection !== undefined ? (
        <DeleteCollection
          collection={collection}
          busy={busy}
          deleting={deleting}
          startDeletion={startDeletion}
        />
      ) : null}{' '}
    </>
  );
}
