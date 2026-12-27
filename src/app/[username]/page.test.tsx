// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { notFound } from 'next/navigation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bob, db, signInAs } from '../../../tests/profileTestDb';
import { signOut } from '../actions';
import Profile from './page';

/*  
Behaviour matrix

|  Visitor  |      Requested profile      |           Expected result          |   |   |
|:---------:|:---------------------------:|:----------------------------------:|---|---|
| Alice     | Nonexistent                 | 404                                |   |   |
| Alice     | Bob (incomplete onboarding) | 404                                |   |   |
| Anonymous | Alice                       | Public profile                     |   |   |
| Bob       | Alice                       | Public profile                     |   |   |
| Alice     | Alice                       | Public profile with owner controls |   |   |
*/

vi.mock('server-only', () => ({}));

vi.mock('../../db', () => import('../../../tests/profileTestDb'));

vi.mock('next/navigation', () => ({
  notFound: vi.fn<typeof notFound>(),
}));

vi.mock('../actions', () => ({
  signOut: vi.fn<typeof signOut>(),
}));

const missing = new Error('Not found');

function profilePage(username: string) {
  return Profile({ params: Promise.resolve({ username }) });
}

describe('Public profile', () => {
  beforeEach(async () => {
    vi.clearAllMocks();

    vi.mocked(notFound).mockImplementation(() => {
      throw missing;
    });

    await db.query("UPDATE curation.profiles SET display_name = 'Alice' WHERE username = 'alice'");
  });

  afterEach(cleanup);

  it.each(['unknown', 'bob'])('hides missing or incomplete profiles (%s)', async (username) => {
    await expect(profilePage(username)).rejects.toBe(missing);
  });

  it.each(['', bob])(
    'shows the public profile without owner controls to visitor "%s"',
    async (id) => {
      signInAs(id);

      render(await profilePage('alice'));

      expect(screen.getByRole('heading', { name: 'Alice' })).toBeTruthy();
      expect(screen.getByText('@alice')).toBeTruthy();
      expect(screen.queryByRole('link', { name: 'Edit profile' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
    },
  );

  it('lets the owner edit their profile and sign out', async () => {
    render(await profilePage('alice'));

    expect(screen.getByRole('link', { name: 'Edit profile' }).getAttribute('href')).toBe(
      '/alice/edit',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));

    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('renders biography markup as plain text with line breaks intact', async () => {
    const bio = 'Screenwriter\n<a href="https://example.invalid">Portfolio</a>';

    await db.query("UPDATE curation.profiles SET bio = $1 WHERE username = 'alice'", [bio]);

    signInAs('');

    render(await profilePage('alice'));

    const biography = screen.getByText(/Screenwriter/);

    expect(biography.textContent).toBe(bio);
    expect(biography.style.whiteSpace).toBe('pre-wrap');
    expect(screen.queryByRole('link')).toBeNull();
  });
});
