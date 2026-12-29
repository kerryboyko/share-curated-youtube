// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sanitizeMarkdown } from '../../utils/sanitizeMarkdown';
import { MarkdownEditor } from './Editor';

vi.mock('../../utils/sanitizeMarkdown', () => ({
  sanitizeMarkdown: vi.fn<typeof sanitizeMarkdown>(),
}));

vi.mock('./Renderer', () => ({
  Renderer: ({ markdown }: { markdown: string }) => <p>{markdown}</p>,
}));

const props = {
  name: 'bio',
  label: 'Biography',
  value: 'Writer',
  onChange: vi.fn<(value: string) => void>(),
};

const clean = {
  links: 0,
  images: 0,
  html: 0,
};

function field() {
  return screen.getByLabelText<HTMLTextAreaElement>('Biography');
}

function toggle() {
  return fireEvent.click(screen.getByLabelText('Show preview'));
}

beforeEach(() => {
  vi.mocked(sanitizeMarkdown).mockImplementation((markdown) => ({
    success: true,
    markdown,
    removed: clean,
  }));
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('Markdown editor', () => {
  it('leaves the draft under parent control', () => {
    const { rerender } = render(<MarkdownEditor {...props} />);

    expect(screen.getByText('6 / 5000')).toBeTruthy();
    expect(screen.queryByRole('region')).toBeNull();

    fireEvent.change(field(), {
      target: { value: 'Author' },
    });

    expect(props.onChange).toHaveBeenCalledExactlyOnceWith('Author');
    expect(field().value).toBe('Writer');

    toggle();

    rerender(<MarkdownEditor {...props} value="Author" />);

    expect(screen.getByRole('region').textContent).toBe('Author');

    toggle();

    expect(screen.queryByRole('region')).toBeNull();
  });

  it('warns without changing or blocking the submitted draft', () => {
    vi.mocked(sanitizeMarkdown).mockReturnValue({
      success: true,
      markdown: 'Read',
      removed: { ...clean, links: 1 },
    });

    const draft = '[Read](/go)';

    render(
      <form>
        <MarkdownEditor {...props} value={draft} />
      </form>,
    );

    toggle();

    expect(screen.getByRole('status')).toBeTruthy();
    expect(screen.getByRole('region').textContent).toBe('Read');
    expect(field().checkValidity()).toBe(true);
    expect(new FormData(field().form ?? undefined).get('bio')).toBe(draft);
  });

  it('blocks complex input and clears the error after correction', () => {
    vi.mocked(sanitizeMarkdown).mockReturnValueOnce({
      success: false,
      error: 'Too complex',
    });

    const { rerender } = render(<MarkdownEditor {...props} />);

    toggle();

    expect(field().checkValidity()).toBe(false);
    expect(screen.getByRole('alert').textContent).toBe('Too complex');
    expect(screen.queryByRole('region')).toBeNull();

    rerender(<MarkdownEditor {...props} value="Fixed" />);

    expect(field().checkValidity()).toBe(true);
    expect(screen.getByRole('region').textContent).toBe('Fixed');
  });

  it('requires publishable text only when required', () => {
    vi.mocked(sanitizeMarkdown).mockReturnValue({
      success: true,
      markdown: '',
      removed: { ...clean, images: 1 },
    });

    const { rerender } = render(<MarkdownEditor {...props} value="![a](b)" required />);

    toggle();

    expect(field().checkValidity()).toBe(false);
    expect(screen.getByText('Nothing to preview.')).toBeTruthy();

    rerender(<MarkdownEditor {...props} value="![a](b)" />);

    expect(field().checkValidity()).toBe(true);
  });

  it('checks the length of both the draft and the processed text', () => {
    const { rerender } = render(<MarkdownEditor {...props} maxLength={5} />);

    expect(field().checkValidity()).toBe(false);

    vi.mocked(sanitizeMarkdown).mockReturnValueOnce({
      success: true,
      markdown: 'longer',
      removed: clean,
    });

    rerender(<MarkdownEditor {...props} value="short" maxLength={5} />);

    expect(field().checkValidity()).toBe(false);
  });
});
