import { expect, test } from 'vitest';
import { usernameSchema, profileSchema } from './validation';
import { MARKDOWN_MAX_LENGTH } from '../utils/markdown';

test('normalizes handles and rejects reserved names', () => {
  expect(usernameSchema.parse(' Kerry_Ann ')).toBe('kerry_ann');
  for (const name of ['Onboarding', 'ADMIN', 'me', 'a/b', 'a'.repeat(41)]) {
    expect(usernameSchema.safeParse(name).success).toBe(false);
  }
});
test('allows an empty bio but requires a display name', () => {
  const input = { username: 'someone', displayName: 'Someone', bio: '' };
  expect(profileSchema.safeParse(input).success).toBe(true);
  expect(profileSchema.safeParse({ ...input, displayName: ' ' }).success).toBe(false);
  expect(profileSchema.safeParse({ ...input, bio: 'a'.repeat(MARKDOWN_MAX_LENGTH) }).success).toBe(
    true,
  );

  expect(
    profileSchema.safeParse({ ...input, bio: 'a'.repeat(MARKDOWN_MAX_LENGTH + 1) }).success,
  ).toBe(false);
});
