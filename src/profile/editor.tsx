'use client';

import {
  type ChangeEventHandler,
  type SubmitEventHandler,
  useCallback,
  useEffect,
  useState,
  useTransition,
} from 'react';
import type { ZodSafeParseResult } from 'zod';
import { isUsernameAvailable, saveProfile } from './actions';
import { usernameSchema } from './validation';
import styles from './editor.module.scss';

interface InitialProfileData {
  username: string;
  displayName: string | null;
  bio: string | null;
  editing: boolean;
}

interface AvailabilityResult {
  name: string;
  ok: boolean;
}

interface EditorState {
  name: string;
  candidate: string | undefined;
  usernameChanged: boolean;
  availabilityChecked: boolean;
  result: AvailabilityResult | undefined;
  parsed: ZodSafeParseResult<string>;
  error: string;
  busy: boolean;
  handleSubmit: SubmitEventHandler<HTMLFormElement>;
  handleUsernameChange: ChangeEventHandler<HTMLInputElement>;
}

function useEditor({
  username,
  editing,
}: Pick<InitialProfileData, 'username' | 'editing'>): EditorState {
  const [name, setName] = useState(editing ? username : '');
  const parsed = usernameSchema.safeParse(name);
  const candidate = parsed.data;
  const usernameChanged = editing && Boolean(candidate) && candidate !== username;
  const [result, setResult] = useState<AvailabilityResult>();
  const [error, setError] = useState('');
  const [busy, start] = useTransition();
  const usernameToCheck = candidate && candidate !== username ? candidate : '';
  useEffect(() => {
    if (!usernameToCheck) {
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      isUsernameAvailable(usernameToCheck)
        .then((ok) => {
          if (active) {
            setResult({ name: usernameToCheck, ok });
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
  }, [usernameToCheck]);
  const availabilityChecked = Boolean(usernameToCheck) && result?.name === usernameToCheck;

  const handleUsernameChange = useCallback<ChangeEventHandler<HTMLInputElement>>(
    (event) => {
      setName(event.target.value);
      setError('');
    },
    [setName, setError],
  );

  const handleSubmit = useCallback<SubmitEventHandler<HTMLFormElement>>(
    (event) => {
      event.preventDefault();
      if (!candidate) {
        return;
      }
      const data = new FormData(event.currentTarget);
      if (usernameChanged) {
        if (
          !window.confirm(
            'Change username to @' +
              candidate +
              '? Your profile and all collection URLs will change. Old links will stop working. Your content stays intact and only you can reclaim @' +
              username +
              '.',
          )
        ) {
          return;
        }
        data.set('confirmed', candidate);
      }
      start(async () => {
        setError(await saveProfile(username, data));
      });
    },
    [candidate, usernameChanged, username, start, setError],
  );

  return {
    name,
    candidate,
    usernameChanged,
    availabilityChecked,
    result,
    parsed,
    error,
    busy,
    handleSubmit,
    handleUsernameChange,
  };
}

export function Editor({ initial }: { initial: InitialProfileData }) {
  const { username, editing } = initial;
  const {
    name,
    candidate,
    usernameChanged,
    availabilityChecked,
    result,
    parsed,
    error,
    busy,
    handleSubmit,
    handleUsernameChange,
  } = useEditor(initial);
  return (
    <>
      <h1>{editing ? 'Edit profile' : 'Choose your username'}</h1>
      <form className={styles.form} onSubmit={handleSubmit}>
        <label>
          Username
          <input
            name="username"
            required
            maxLength={40}
            autoCapitalize="none"
            value={name}
            onChange={handleUsernameChange}
          />
        </label>
        <small aria-live="polite">
          {!name
            ? 'Use 3–40 characters.'
            : !parsed.success
              ? parsed.error.issues[0].message
              : '/' +
                candidate +
                (availabilityChecked ? (result?.ok ? ' · Available' : ' · Unavailable') : '')}
        </small>
        {usernameChanged && (
          <aside>
            Your profile and all collection links will move from <b>/{username}</b> to{' '}
            <b>/{candidate}</b>. Old links won’t redirect. You can switch back later.
          </aside>
        )}
        <label>
          Display name
          <input
            name="displayName"
            required
            defaultValue={initial.displayName ?? ''}
            maxLength={100}
          />
        </label>
        <label>
          Biography (optional)
          <textarea name="bio" rows={4} maxLength={1000} defaultValue={initial.bio ?? ''} />
        </label>
        {error && <p role="alert">{error}</p>}
        <button disabled={busy || !candidate || Boolean(availabilityChecked && !result?.ok)}>
          {busy ? 'Saving…' : usernameChanged ? 'Change username' : 'Save profile'}
        </button>
        {editing && <a href={'/' + username}>Cancel</a>}
      </form>
    </>
  );
}
