import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as sanitizer from '../../utils/sanitizeMarkdown';
import { Renderer } from './Renderer';

function render(markdown: string): string {
  return renderToStaticMarkup(<Renderer markdown={markdown} />);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Markdown renderer', () => {
  it.each([
    ['## Films', '<h2>Films</h2>'],
    ['### Films', '<h3>Films</h3>'],
    ['#### Films', '<h4>Films</h4>'],
    ['# Films', 'Films'],
    ['**Bold**', '<strong>Bold</strong>'],
    ['*Italic*', '<em>Italic</em>'],
    ['~~Gone~~', '<del>Gone</del>'],
    ['First\nSecond', '<br/>'],
    ['- First', '<ul>'],
    ['1. First', '<ol>'],
    ['> Quote', '<blockquote>'],
    ['---', '<hr/>'],
    ['`<br>`', '<code>&lt;br&gt;</code>'],
    ['~~~\nexample\n~~~', '<pre><code>example'],
  ])('renders %s', (input, expected) => {
    expect(render(input)).toContain(expected);
  });

  it('preserves link labels and removes destinations', () => {
    expect(render('[Read more](https://example.com)')).toBe('<p>Read more</p>');
  });

  it('blocks unsupported elements even if sanitisation misses them', () => {
    const markdown = '# Title\n\n[Go](/go) ![Image](/img) <iframe></iframe>';

    vi.spyOn(sanitizer, 'sanitizeMarkdown').mockReturnValueOnce({
      success: true,
      markdown,
      removed: {
        links: 0,
        images: 0,
        html: 0,
      },
    });

    const html = render(markdown);

    expect(html).toContain('Go');
    expect(html).not.toMatch(/<(h1|a|img|iframe)\b/);
  });

  it('displays a sanitisation error', () => {
    vi.spyOn(sanitizer, 'sanitizeMarkdown').mockReturnValueOnce({
      success: false,
      error: 'Too complex',
    });

    expect(render('input')).toBe('<p role="alert">Too complex</p>');
  });
});
