import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getMetadataCacheStatus,
  METADATA_MAX_AGE,
  METADATA_REFRESH_INTERVAL,
  METADATA_RETRY_INTERVAL,
  shouldRefreshMetadata,
} from './cache';

const now = new Date('2026-12-30T12:00:00Z');

function ago(milliseconds: number): Date {
  return new Date(now.getTime() - milliseconds);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('getMetadataCacheStatus', () => {
  it('identifies missing metadata', () => {
    expect(getMetadataCacheStatus(null)).toBe('missing');
  });

  it('identifies newly fetched metadata as fresh', () => {
    expect(getMetadataCacheStatus(now)).toBe('fresh');
  });

  it('keeps metadata fresh until the refresh interval expires', () => {
    expect(getMetadataCacheStatus(ago(METADATA_REFRESH_INTERVAL - 1))).toBe('fresh');
  });

  it('marks metadata stale at the refresh boundary', () => {
    expect(getMetadataCacheStatus(ago(METADATA_REFRESH_INTERVAL))).toBe('stale');
  });

  it('keeps stale metadata usable until expiry', () => {
    expect(getMetadataCacheStatus(ago(METADATA_MAX_AGE - 1))).toBe('stale');
  });

  it('expires metadata at the maximum age', () => {
    expect(getMetadataCacheStatus(ago(METADATA_MAX_AGE))).toBe('expired');
  });

  it('identifies metadata beyond the maximum age as expired', () => {
    expect(getMetadataCacheStatus(ago(METADATA_MAX_AGE + 1))).toBe('expired');
  });

  it('supports an explicitly supplied reference time', () => {
    const future = new Date(now.getTime() + METADATA_REFRESH_INTERVAL);

    expect(getMetadataCacheStatus(now, future)).toBe('stale');
  });
});

describe('shouldRefreshMetadata', () => {
  it('requests metadata that has never been fetched', () => {
    expect(
      shouldRefreshMetadata({
        metadataFetchedAt: null,
        metadataCheckedAt: null,
      }),
    ).toBe(true);
  });

  it('does not refresh fresh metadata', () => {
    expect(
      shouldRefreshMetadata({
        metadataFetchedAt: now,
        metadataCheckedAt: now,
      }),
    ).toBe(false);
  });

  it('does not refresh fresh metadata with a missing check timestamp', () => {
    expect(
      shouldRefreshMetadata({
        metadataFetchedAt: now,
        metadataCheckedAt: null,
      }),
    ).toBe(false);
  });

  it('refreshes stale metadata', () => {
    expect(
      shouldRefreshMetadata({
        metadataFetchedAt: ago(METADATA_REFRESH_INTERVAL),
        metadataCheckedAt: ago(METADATA_REFRESH_INTERVAL),
      }),
    ).toBe(true);
  });

  it('refreshes stale metadata without a previous check timestamp', () => {
    expect(
      shouldRefreshMetadata({
        metadataFetchedAt: ago(METADATA_REFRESH_INTERVAL),
        metadataCheckedAt: null,
      }),
    ).toBe(true);
  });

  it('respects the retry interval after a failed initial lookup', () => {
    expect(
      shouldRefreshMetadata({
        metadataFetchedAt: null,
        metadataCheckedAt: ago(METADATA_RETRY_INTERVAL - 1),
      }),
    ).toBe(false);
  });

  it('allows another attempt at the retry boundary', () => {
    expect(
      shouldRefreshMetadata({
        metadataFetchedAt: null,
        metadataCheckedAt: ago(METADATA_RETRY_INTERVAL),
      }),
    ).toBe(true);
  });

  it('respects the retry interval after a failed refresh', () => {
    expect(
      shouldRefreshMetadata({
        metadataFetchedAt: ago(METADATA_REFRESH_INTERVAL),
        metadataCheckedAt: now,
      }),
    ).toBe(false);
  });

  it('refreshes expired metadata', () => {
    expect(
      shouldRefreshMetadata({
        metadataFetchedAt: ago(METADATA_MAX_AGE),
        metadataCheckedAt: ago(METADATA_RETRY_INTERVAL),
      }),
    ).toBe(true);
  });

  it('respects the retry interval even when metadata has expired', () => {
    expect(
      shouldRefreshMetadata({
        metadataFetchedAt: ago(METADATA_MAX_AGE),
        metadataCheckedAt: now,
      }),
    ).toBe(false);
  });

  it('supports an explicitly supplied reference time', () => {
    const future = new Date(now.getTime() + METADATA_REFRESH_INTERVAL);

    expect(
      shouldRefreshMetadata(
        {
          metadataFetchedAt: now,
          metadataCheckedAt: now,
        },
        future,
      ),
    ).toBe(true);
  });
});
