// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { notFound } from 'next/navigation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bob, db, signInAs } from '../../../tests/testDb';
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

vi.mock('../../db', () => import('../../../tests/testDb'));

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

  it('strips HTML links while preserving biography text and line breaks', async () => {
    const bio = 'Screenwriter\n<a href="https://example.invalid">Portfolio</a>';

    await db.query("UPDATE curation.profiles SET bio = $1 WHERE username = 'alice'", [bio]);

    signInAs('');

    render(await profilePage('alice'));

    const biography = screen.getByText(/Screenwriter/);

    expect(biography.textContent).toBe('Screenwriter\nPortfolio');
    expect(biography.querySelector('br')).not.toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('strips HTML links while preserving biography text and line breaks in markdown format', async () => {
    const bio = 'Screenwriter and **computer programmer**.';

    await db.query("UPDATE curation.profiles SET bio = $1 WHERE username = 'alice'", [bio]);

    signInAs('');

    render(await profilePage('alice'));

    const biography = screen.getByText(/Screenwriter/);

    expect(biography.textContent).toBe('Screenwriter and computer programmer.');
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('computer programmer').tagName).toBe('STRONG');
  });
});
