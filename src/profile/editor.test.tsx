// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isUsernameAvailable, saveProfile } from './actions';
import { Editor } from './editor';

vi.mock('./actions', () => ({
  isUsernameAvailable: vi.fn<typeof isUsernameAvailable>(),
  saveProfile: vi.fn<typeof saveProfile>(),
}));
const existing = { username: 'kerryann', displayName: 'Kerry Ann', bio: 'Writer', editing: true };
const first = { username: 'user-123', displayName: null, bio: null, editing: false };

function username(value: string) {
  fireEvent.change(screen.getByLabelText('Username'), { target: { value } });
}

function submitButton() {
  return screen.getByRole<HTMLButtonElement>('button');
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

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(isUsernameAvailable).mockResolvedValue(true);
  vi.mocked(saveProfile).mockResolvedValue('');
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

describe('Profile editor', () => {
  it('starts onboarding with empty fields and hides the generated handle', () => {
    render(<Editor initial={first} />);
    expect(screen.getByRole('heading').textContent).toBe('Choose your username');
    expect(screen.getByLabelText<HTMLInputElement>('Username').value).toBe('');
    expect(screen.getByLabelText<HTMLInputElement>('Display name').value).toBe('');
    expect(screen.queryByRole('link')).toBeNull();
    expect(submitButton().disabled).toBe(true);
  });

  it('submits onboarding without asking for a rename confirmation', async () => {
    render(<Editor initial={first} />);
    username('FirstHandle');
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Kerry' } });
    await advance();
    await submit();
    expect(window.confirm).not.toHaveBeenCalled();
    expect(saveProfile).toHaveBeenCalledTimes(1);
    const [previous, data] = vi.mocked(saveProfile).mock.calls[0];
    expect(previous).toBe(first.username);
    expect(Object.fromEntries(data)).toEqual({
      username: 'FirstHandle',
      displayName: 'Kerry',
      bio: '',
    });
  });

  it('renders the current profile and treats case-only edits as the same username', async () => {
    render(<Editor initial={existing} />);
    expect(screen.getByLabelText<HTMLInputElement>('Username').value).toBe('kerryann');
    expect(screen.getByRole('link', { name: 'Cancel' }).getAttribute('href')).toBe('/kerryann');
    username('KerryAnn');
    await advance();
    expect(isUsernameAvailable).not.toHaveBeenCalled();
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(submitButton().disabled).toBe(false);
  });

  it('saves biography edits without confirmation', async () => {
    render(<Editor initial={existing} />);
    fireEvent.change(screen.getByLabelText(/Biography/), { target: { value: 'Screenwriter' } });
    await submit();
    expect(window.confirm).not.toHaveBeenCalled();
    expect(Object.fromEntries(vi.mocked(saveProfile).mock.calls[0][1])).toEqual({
      username: 'kerryann',
      displayName: 'Kerry Ann',
      bio: 'Screenwriter',
    });
  });

  it.each(['xy', 'a/b', 'Admin', 'ONBOARDING'])(
    'blocks invalid or reserved handle %s locally',
    async (name) => {
      render(<Editor initial={existing} />);
      username(name);
      await advance();
      expect(submitButton().disabled).toBe(true);
      expect(isUsernameAvailable).not.toHaveBeenCalled();
      await submit();
      expect(saveProfile).not.toHaveBeenCalled();
    },
  );

  it('debounces typing and checks only the normalized final handle', async () => {
    render(<Editor initial={existing} />);
    username('Kerry');
    await advance(399);
    username('KerryWrites');
    await advance(399);
    expect(isUsernameAvailable).not.toHaveBeenCalled();
    await advance(1);
    expect(isUsernameAvailable).toHaveBeenCalledExactlyOnceWith('kerrywrites');
    expect(screen.getByText('/kerrywrites · Available')).toBeTruthy();
  });

  it('cancels a pending check when unmounted', async () => {
    const { unmount } = render(<Editor initial={existing} />);
    username('pending');
    unmount();
    await advance();
    expect(isUsernameAvailable).not.toHaveBeenCalled();
  });

  it('disables submission when taken and clears the warning for a new candidate', async () => {
    vi.mocked(isUsernameAvailable).mockResolvedValueOnce(false);
    render(<Editor initial={existing} />);
    username('taken');
    await advance();
    expect(screen.getByText('/taken · Unavailable')).toBeTruthy();
    expect(submitButton().disabled).toBe(true);
    await submit();
    expect(saveProfile).not.toHaveBeenCalled();
    username('another');
    expect(screen.queryByText(/Unavailable/)).toBeNull();
    await advance();
    expect(submitButton().disabled).toBe(false);
  });

  it('ignores a late response for a previous username', async () => {
    const older = Promise.withResolvers<boolean>();
    vi.mocked(isUsernameAvailable).mockReturnValueOnce(older.promise);
    render(<Editor initial={existing} />);
    username('older');
    await advance();
    username('newer');
    await advance();
    await act(async () => {
      older.resolve(false);
    });
    expect(screen.getByText('/newer · Available')).toBeTruthy();
    expect(submitButton().disabled).toBe(false);
  });

  it('leaves the final decision to the server if the availability check fails', async () => {
    vi.mocked(isUsernameAvailable).mockRejectedValueOnce(new Error('Offline'));
    render(<Editor initial={existing} />);
    username('offline');
    await advance();
    expect(screen.getByText('/offline', { selector: '[aria-live]' })).toBeTruthy();
    expect(submitButton().disabled).toBe(false);
  });

  it('warns about moving URLs and respects cancellation', async () => {
    vi.mocked(window.confirm).mockReturnValue(false);
    render(<Editor initial={existing} />);
    username('NewName');
    expect(screen.getByRole('complementary').textContent).toContain('from /kerryann to /newname');
    await submit();
    expect(window.confirm).toHaveBeenCalledWith(
      expect.stringContaining('Old links will stop working'),
    );
    expect(saveProfile).not.toHaveBeenCalled();
  });

  it('binds confirmation to the normalized new name and saves against the original', async () => {
    render(<Editor initial={existing} />);
    username('NewName');
    await submit();
    expect(window.confirm).toHaveBeenCalledTimes(1);
    expect(saveProfile).toHaveBeenCalledExactlyOnceWith('kerryann', expect.any(FormData));
    expect(vi.mocked(saveProfile).mock.calls[0][1].get('confirmed')).toBe('newname');
  });

  it('prevents duplicate saves while pending, then clears the server error on typing', async () => {
    const pending = Promise.withResolvers<string>();
    vi.mocked(saveProfile).mockReturnValueOnce(pending.promise);
    render(<Editor initial={existing} />);
    await submit();
    expect(submitButton().textContent).toBe('Saving…');
    expect(submitButton().disabled).toBe(true);
    await submit();
    expect(saveProfile).toHaveBeenCalledTimes(1);
    await act(async () => {
      pending.resolve('That username is unavailable');
    });
    expect(screen.getByRole('alert').textContent).toBe('That username is unavailable');
    expect(submitButton().disabled).toBe(false);
    username('newhandle');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('rejects direct form submission when the username is invalid', () => {
    render(<Editor initial={existing} />);

    username('xy');

    const form = submitButton().form;

    if (form === null) {
      throw new Error('Expected the submit button to belong to a form');
    }

    fireEvent.submit(form);

    expect(saveProfile).not.toHaveBeenCalled();
    expect(window.confirm).not.toHaveBeenCalled();
  });

  it('ignores a late availability failure for a previous username', async () => {
    const older = Promise.withResolvers<boolean>();

    vi.mocked(isUsernameAvailable).mockReturnValueOnce(older.promise);

    render(<Editor initial={existing} />);

    username('older');
    await advance();

    username('newer');
    await advance();

    await act(async () => {
      older.reject(new Error('Network failure'));
    });

    expect(screen.getByText('/newer · Available')).toBeTruthy();
    expect(submitButton().disabled).toBe(false);
  });
});
