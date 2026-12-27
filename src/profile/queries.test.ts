import { expect, it, vi } from 'vitest';
import { bob, signInAs } from '../../tests/profileTestDb';
import { getCurrentUserProfile } from './queries';

vi.mock('server-only', () => ({}));
vi.mock('../db', () => import('../../tests/profileTestDb'));

it('returns the signed-in profile even when another profile exists', async () => {
  signInAs(bob);

  expect(await getCurrentUserProfile()).toMatchObject({
    id: bob,
    username: 'bob',
  });
});

it('returns undefined for a signed-out visitor', async () => {
  signInAs('');

  expect(await getCurrentUserProfile()).toBeUndefined();
});
