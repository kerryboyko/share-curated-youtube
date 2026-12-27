import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    return new URL(route.request().url()).hostname === '127.0.0.1'
      ? route.continue()
      : route.abort();
  });
});

test('missing configuration', async ({ page }) => {
  await page.goto('http://127.0.0.1:5180');
  await expect(page.getByText(/To enable sign-in/)).toBeVisible();
});

test('requests Google OAuth', async ({ page }) => {
  await page.goto('http://127.0.0.1:5181');
  const request = page.waitForRequest('https://example.invalid/auth/v1/authorize**');
  await page.getByRole('button', { name: 'Sign in with Google' }).click();
  expect(new URL((await request).url()).searchParams.get('provider')).toBe('google');
});

test('rejects callback without a code and ignores external return URLs', async ({ request }) => {
  const response = await request.get(
    'http://127.0.0.1:5181/auth/callback?next=https://example.invalid',
    { maxRedirects: 0 },
  );
  expect(response.status()).toBe(307);
  expect(response.headers().location).toBe('/?error=callback');
});

test('sign-in form is rendered on the server', async ({ request }) => {
  const response = await request.get('http://127.0.0.1:5181/');
  expect(await response.text()).toContain('Sign in with Google');
  expect(response.headers()['cache-control']).toContain('no-store');
});
