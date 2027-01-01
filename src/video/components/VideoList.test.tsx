// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { METADATA_MAX_AGE, METADATA_REFRESH_INTERVAL } from '@/youtube/cache';
import type { CollectionVideo } from '../queries';
import { VideoList } from './VideoList';

const now = new Date('2027-01-01T12:00:00Z');

const video: CollectionVideo = {
  youtubeId: 'dQw4w9WgXcQ',
  title: 'Visual Storytelling',
  channelName: 'Example Channel',
  thumbnailUrl: null,
  durationSeconds: null,
  metadataFetchedAt: now,
  metadataCheckedAt: now,
  commentary: 'An **excellent** example.',
  position: 0,
  startSeconds: null,
  endSeconds: null,
};

function renderVideo(overrides: Partial<CollectionVideo> = {}) {
  return render(<VideoList videos={[{ ...video, ...overrides }]} />);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('VideoList', () => {
  it('renders an empty list when supplied no videos', () => {
    render(<VideoList videos={[]} />);

    expect(screen.getByRole('list')).toBeTruthy();
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  });
  it('renders the video title', () => {
    renderVideo();

    expect(
      screen.getByRole('heading', {
        level: 3,
        name: 'Visual Storytelling',
      }),
    ).toBeTruthy();
  });

  it('renders the channel name', () => {
    renderVideo();

    expect(screen.getByText('Example Channel')).toBeTruthy();
  });

  it('renders an ordered list', () => {
    renderVideo();

    expect(screen.getByRole('list').tagName).toBe('OL');
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });

  it('preserves the supplied video order', () => {
    render(
      <VideoList
        videos={[
          video,
          {
            ...video,
            youtubeId: 'abcdefghijk',
            title: 'Character Development',
            position: 1,
          },
        ]}
      />,
    );

    const headings = screen.getAllByRole('heading', { level: 3 });

    expect(headings.map((heading) => heading.textContent)).toEqual([
      'Visual Storytelling',
      'Character Development',
    ]);
  });

  it('renders formatted commentary', () => {
    renderVideo();

    expect(screen.getByText('excellent').tagName).toBe('STRONG');
  });

  it('supports videos without commentary', () => {
    renderVideo({ commentary: null });

    expect(screen.queryByText('excellent')).toBeNull();
    expect(screen.getByRole('heading')).toBeTruthy();
  });

  it('supports videos without a channel name', () => {
    renderVideo({ channelName: null });

    expect(screen.queryByText('Example Channel')).toBeNull();
  });

  it('does not render a timestamp label when no range is supplied', () => {
    renderVideo();

    expect(screen.queryByText(/Suggested segment|Starts at|Watch until/)).toBeNull();
  });
});

describe('Video timestamps', () => {
  it('displays a suggested segment', () => {
    renderVideo({ startSeconds: 90, endSeconds: 240 });

    expect(screen.getByText('Suggested segment: 01:30–04:00')).toBeTruthy();
  });

  it('displays a start timestamp independently', () => {
    renderVideo({ startSeconds: 90 });

    expect(screen.getByText('Starts at 01:30')).toBeTruthy();
  });

  it('displays an end timestamp independently', () => {
    renderVideo({ endSeconds: 240 });

    expect(screen.getByText('Watch until 04:00')).toBeTruthy();
  });

  it('preserves an explicit zero start timestamp', () => {
    renderVideo({ startSeconds: 0, endSeconds: 90 });

    expect(screen.getByText('Suggested segment: 00:00–01:30')).toBeTruthy();
  });

  it('supports segments exceeding an hour', () => {
    renderVideo({ startSeconds: 3600, endSeconds: 3723 });

    expect(screen.getByText('Suggested segment: 1:00:00–1:02:03')).toBeTruthy();
  });
});

describe('External YouTube links', () => {
  it('constructs the correct external URL', () => {
    renderVideo();

    expect(screen.getByRole('link').getAttribute('href')).toBe(
      `https://www.youtube.com/watch?v=${video.youtubeId}`,
    );
  });

  it('includes the start timestamp', () => {
    renderVideo({ startSeconds: 90, endSeconds: 180 });

    expect(screen.getByRole('link').getAttribute('href')).toBe(
      `https://www.youtube.com/watch?v=${video.youtubeId}&t=90`,
    );
  });

  it('provides an accessible description of the destination', () => {
    renderVideo();

    expect(
      screen.getByRole('link', {
        name: 'Watch Visual Storytelling on YouTube',
      }),
    ).toBeTruthy();
  });

  it('opens external links without sending a referrer', () => {
    renderVideo();

    const link = screen.getByRole('link');

    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(link.getAttribute('rel')).toContain('noreferrer');
  });

  it('does not automatically embed videos or load remote images', () => {
    const { container } = renderVideo({
      thumbnailUrl: `https://i.ytimg.com/vi/${video.youtubeId}/hqdefault.jpg`,
    });

    expect(container.querySelector('iframe')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
  });
});

describe('Video metadata availability', () => {
  it('falls back to the video ID when the title is missing', () => {
    renderVideo({ title: null });

    expect(screen.getByRole('heading').textContent).toBe(`YouTube video ${video.youtubeId}`);
  });

  it('displays stale metadata that has not expired', () => {
    renderVideo({
      metadataFetchedAt: new Date(now.getTime() - METADATA_REFRESH_INTERVAL),
    });

    expect(screen.getByText('Visual Storytelling')).toBeTruthy();
    expect(screen.getByText('Example Channel')).toBeTruthy();
  });

  it('hides expired metadata', () => {
    renderVideo({
      metadataFetchedAt: new Date(now.getTime() - METADATA_MAX_AGE),
    });

    expect(screen.queryByText('Visual Storytelling')).toBeNull();
    expect(screen.queryByText('Example Channel')).toBeNull();

    expect(screen.getByRole('heading').textContent).toBe(`YouTube video ${video.youtubeId}`);
  });

  it('hides metadata without a successful retrieval timestamp', () => {
    renderVideo({
      metadataFetchedAt: null,
      metadataCheckedAt: null,
    });

    expect(screen.queryByText('Visual Storytelling')).toBeNull();
    expect(screen.queryByText('Example Channel')).toBeNull();
  });

  it('preserves commentary and timestamps when metadata expires', () => {
    renderVideo({
      metadataFetchedAt: new Date(now.getTime() - METADATA_MAX_AGE),
      startSeconds: 90,
      endSeconds: 180,
    });

    expect(screen.getByText('excellent')).toBeTruthy();
    expect(screen.getByText('Suggested segment: 01:30–03:00')).toBeTruthy();
    expect(screen.getByRole('link')).toBeTruthy();
  });
});
