// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addVideoToCollection } from './actions';
import { VideoEditor } from './editor';

vi.mock('./actions', () => ({
  addVideoToCollection: vi.fn<typeof addVideoToCollection>(),
}));

const videoId = 'dQw4w9WgXcQ';
const otherVideoId = 'abcdefghijk';

const collection = {
  collectionId: '20000000-0000-4000-8000-000000000001',
  collectionTitle: 'The Art of Screenwriting',
  username: 'alice',
  slug: 'screenwriting',
};

function videoInput() {
  return screen.getByLabelText<HTMLInputElement>('YouTube URL or video ID');
}

function startInput() {
  return screen.getByLabelText<HTMLInputElement>('Start time');
}

function endInput() {
  return screen.getByLabelText<HTMLInputElement>('End time');
}

function commentaryInput() {
  return screen.getByLabelText<HTMLTextAreaElement>(/Commentary/);
}

function submitButton() {
  return screen.getByRole<HTMLButtonElement>('button', {
    name: /Add video|Adding…/,
  });
}

function change(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  fireEvent.change(element, { target: { value } });
}

async function submit() {
  await act(async () => {
    fireEvent.click(submitButton());
  });
}

beforeEach(() => {
  vi.mocked(addVideoToCollection).mockResolvedValue('');
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('Video editor', () => {
  it('renders the collection title and empty fields', () => {
    render(<VideoEditor {...collection} />);

    expect(screen.getByRole('heading').textContent).toBe('Add a video');
    expect(screen.getByText(collection.collectionTitle)).toBeTruthy();
    expect(videoInput().value).toBe('');
    expect(startInput().value).toBe('');
    expect(endInput().value).toBe('');
    expect(commentaryInput().value).toBe('');
    expect(submitButton().disabled).toBe(true);
  });

  it('provides a link back to the collection', () => {
    render(<VideoEditor {...collection} />);

    expect(screen.getByRole('link', { name: 'Cancel' }).getAttribute('href')).toBe(
      '/alice/c/screenwriting',
    );
  });

  it('disables submission for whitespace-only input', () => {
    render(<VideoEditor {...collection} />);

    change(videoInput(), '   ');

    expect(submitButton().disabled).toBe(true);
  });

  it('accepts a raw video ID', () => {
    render(<VideoEditor {...collection} />);

    change(videoInput(), videoId);

    expect(submitButton().disabled).toBe(false);
    expect(startInput().value).toBe('');
    expect(endInput().value).toBe('');
  });

  it('does not contact the server while entering a URL', () => {
    render(<VideoEditor {...collection} />);

    change(videoInput(), `https://youtu.be/${videoId}?t=90`);

    expect(addVideoToCollection).not.toHaveBeenCalled();
  });

  it('rejects invalid URLs before submitting', async () => {
    render(<VideoEditor {...collection} />);

    change(videoInput(), 'https://example.com');
    await submit();

    expect(screen.getByRole('alert').textContent).toBe(
      'Enter a valid YouTube video URL or video ID.',
    );

    expect(addVideoToCollection).not.toHaveBeenCalled();
  });

  it('submits a video without optional fields', async () => {
    render(<VideoEditor {...collection} />);

    change(videoInput(), videoId);

    await submit();

    expect(addVideoToCollection).toHaveBeenCalledExactlyOnceWith(
      collection.collectionId,
      expect.any(FormData),
    );

    const [, data] = vi.mocked(addVideoToCollection).mock.calls[0];

    expect(Object.fromEntries(data)).toEqual({
      youtubeId: videoId,
      commentary: '',
      startSeconds: '',
      endSeconds: '',
    });
  });

  it('submits commentary and manually entered timestamps', async () => {
    render(<VideoEditor {...collection} />);

    change(videoInput(), videoId);
    change(startInput(), '01:30');
    change(endInput(), '03:00');
    change(commentaryInput(), 'An **excellent** video.');

    await submit();

    const [, data] = vi.mocked(addVideoToCollection).mock.calls[0];

    expect(Object.fromEntries(data)).toEqual({
      youtubeId: videoId,
      commentary: 'An **excellent** video.',
      startSeconds: '01:30',
      endSeconds: '03:00',
    });
  });
});

describe('Automatic timestamp extraction', () => {
  it.each([
    ['?t=90', '01:30'],
    ['?t=1m30s', '01:30'],
    ['?t=1h2m3s', '1:02:03'],
    ['?start=120', '02:00'],
    ['#t=45', '00:45'],
    ['?t=0', '00:00'],
  ])('populates the start timestamp from %s', (suffix, expected) => {
    render(<VideoEditor {...collection} />);

    change(videoInput(), `https://youtu.be/${videoId}${suffix}`);

    expect(startInput().value).toBe(expected);
    expect(endInput().value).toBe('');
  });

  it('populates both timestamps from an embed URL', () => {
    render(<VideoEditor {...collection} />);

    change(videoInput(), `https://www.youtube.com/embed/${videoId}?start=30&end=90`);

    expect(startInput().value).toBe('00:30');
    expect(endInput().value).toBe('01:30');
  });

  it('preserves a manually overridden start time for the same video', () => {
    render(<VideoEditor {...collection} />);

    change(videoInput(), `https://youtu.be/${videoId}?t=90`);
    change(startInput(), '02:00');
    change(videoInput(), `https://youtu.be/${videoId}?t=120&end=240`);

    expect(startInput().value).toBe('02:00');
    expect(endInput().value).toBe('04:00');
  });

  it('preserves a manually overridden end time independently', () => {
    render(<VideoEditor {...collection} />);

    change(videoInput(), `https://youtu.be/${videoId}?t=90`);
    change(endInput(), '05:00');
    change(videoInput(), `https://youtu.be/${videoId}?t=120&end=240`);

    expect(startInput().value).toBe('02:00');
    expect(endInput().value).toBe('05:00');
  });

  it('allows an automatically populated timestamp to be cleared', async () => {
    render(<VideoEditor {...collection} />);

    change(videoInput(), `https://youtu.be/${videoId}?t=90`);
    change(startInput(), '');

    await submit();

    const [, data] = vi.mocked(addVideoToCollection).mock.calls[0];

    expect(data.get('startSeconds')).toBe('');
  });

  it('resets timestamps when a different video is supplied', () => {
    render(<VideoEditor {...collection} />);

    change(videoInput(), videoId);
    change(startInput(), '01:00');
    change(endInput(), '02:00');

    change(videoInput(), `https://youtu.be/${otherVideoId}?t=30`);

    expect(startInput().value).toBe('00:30');
    expect(endInput().value).toBe('');
  });

  it('preserves commentary when changing videos', () => {
    render(<VideoEditor {...collection} />);

    change(videoInput(), videoId);
    change(commentaryInput(), 'My interpretation.');
    change(videoInput(), otherVideoId);

    expect(commentaryInput().value).toBe('My interpretation.');
  });

  it('rejects an invalid timestamp range', async () => {
    render(<VideoEditor {...collection} />);

    change(videoInput(), videoId);
    change(startInput(), '03:00');
    change(endInput(), '02:00');

    await submit();

    expect(screen.getByRole('alert').textContent).toBe(
      'The end timestamp must be later than the start timestamp.',
    );

    expect(addVideoToCollection).not.toHaveBeenCalled();
  });
});

describe('Video submission', () => {
  it('displays server errors', async () => {
    vi.mocked(addVideoToCollection).mockResolvedValueOnce(
      'This video is already in your collection.',
    );

    render(<VideoEditor {...collection} />);

    change(videoInput(), videoId);

    await submit();

    expect(screen.getByRole('alert').textContent).toBe('This video is already in your collection.');
  });

  it.each([
    ['URL', videoInput, otherVideoId],
    ['start timestamp', startInput, '30'],
    ['end timestamp', endInput, '120'],
    ['commentary', commentaryInput, 'Updated commentary.'],
  ] as const)('clears errors when changing the %s', async (_name, input, value) => {
    vi.mocked(addVideoToCollection).mockResolvedValueOnce('Something went wrong.');

    render(<VideoEditor {...collection} />);

    change(videoInput(), videoId);

    await submit();

    expect(screen.getByRole('alert')).toBeTruthy();

    change(input(), value);

    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('prevents duplicate submissions while saving', async () => {
    const pending = Promise.withResolvers<string>();

    vi.mocked(addVideoToCollection).mockReturnValueOnce(pending.promise);

    render(<VideoEditor {...collection} />);

    change(videoInput(), videoId);

    await submit();

    expect(submitButton().disabled).toBe(true);
    expect(submitButton().textContent).toBe('Adding…');
    expect(videoInput().disabled).toBe(true);

    const form = submitButton().form;

    if (form === null) {
      throw new Error('Expected the submit button to belong to a form.');
    }

    fireEvent.submit(form);

    expect(addVideoToCollection).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.resolve('Could not add the video. Please try again.');
    });

    expect(submitButton().disabled).toBe(false);
    expect(videoInput().disabled).toBe(false);
  });
});
