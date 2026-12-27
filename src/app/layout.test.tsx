// @vitest-environment jsdom

import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import Layout, { metadata } from './layout';

it('sets the default page title', () => {
  expect(metadata.title).toBe('Share Curated YouTube');
});

it('renders an English document with the site name and page content inside main', () => {
  const html = renderToStaticMarkup(
    <Layout>
      <h1>Profile</h1>
    </Layout>,
  );

  const page = new DOMParser().parseFromString(html, 'text/html');

  expect(page.documentElement.lang).toBe('en');
  expect(page.querySelector('main strong')?.textContent).toContain('Share Curated YouTube');
  expect(page.querySelector('main h1')?.textContent).toBe('Profile');
});
