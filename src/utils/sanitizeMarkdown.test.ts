import { remark } from 'remark';
import remarkGfm from 'remark-gfm';
import { describe, expect, it } from 'vitest';
import { containsProhibitedContent, sanitizeMarkdown } from './sanitizeMarkdown';

const processor = remark().use(remarkGfm);

const empty = {
  links: 0,
  images: 0,
  html: 0,
};

describe('containsProhibitedContent', () => {
  it.each([
    ['**Film studies**', false],
    ['[Read](/go)', true],
    ['![Poster](poster.jpg)', true],
    ['<br>', true],
  ] as const)('checks %s without modifying the tree', (input, expected) => {
    const tree = processor.parse(input);
    const original = structuredClone(tree);

    expect(containsProhibitedContent(tree)).toBe(expected);
    expect(tree).toEqual(original);
  });
});

describe('sanitizeMarkdown', () => {
  it.each([
    '',
    '## Films\n\n**Bold** and ~~cut~~',
    '- First\n- Second\n',
    '> Sinéad’s *favourite* films',
    '`<br>`',
  ])('preserves permitted Markdown exactly (%s)', (input) => {
    expect(sanitizeMarkdown(input)).toEqual({
      success: true,
      markdown: input,
      removed: empty,
    });
  });

  it.each([
    ['[**Read more**](https://example.com)', '**Read more**', 1, 0, 0],
    ['[a](/a)[b](/b)', 'ab', 2, 0, 0],
    ['[Read][r]\n\n[r]: /redirect', 'Read', 2, 0, 0],
    ['https://example.com', '', 1, 0, 0],
    ['<https://example.com>', '', 1, 0, 0],
    ['www.example.com', '', 1, 0, 0],
    ['![Image](example.jpg)', '', 0, 1, 0],
    ['![Image][i]\n\n[i]: /image', '', 1, 1, 0],
    ['<a href="/redirect">Read more</a>', 'Read more', 0, 0, 2],
    ['<script>alert(1)</script>', '', 0, 0, 1],
    ['Hi <script>alert(1)</script>there', 'Hi there', 0, 0, 1],
    ['[https://example.com](/redirect)', '', 2, 0, 0],
    ['Note[^1]\n\n[^1]: See here', 'Note', 2, 0, 0],
    ['[![alt](img)](/go)<br>', '', 1, 1, 1],
  ] as const)('cleans %s', (input, markdown, links, images, html) => {
    expect(sanitizeMarkdown(input)).toEqual({
      success: true,
      markdown,
      removed: { links, images, html },
    });

    expect(sanitizeMarkdown(markdown)).toEqual({
      success: true,
      markdown,
      removed: empty,
    });
  });
});
