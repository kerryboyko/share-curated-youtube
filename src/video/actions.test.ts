import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { refreshVideoMetadata } from '@/youtube/metadata';
import { bob, db, signInAs, withDatabase } from '@tests/testDb';
import {
  collectionId,
  otherCollectionId,
  otherVideoId,
  seedCollections,
  videoId,
} from '@tests/videoFixtures';
import { addVideoToCollection } from './actions';

vi.mock('server-only', () => ({}));

vi.mock('@/db', () => import('@tests/testDb'));

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn<typeof revalidatePath>(),
}));

vi.mock('next/navigation', () => ({
  redirect: vi.fn<typeof redirect>(),
}));

vi.mock('@/youtube/metadata', () => ({
  refreshVideoMetadata: vi.fn<typeof refreshVideoMetadata>(),
}));

const redirected = new Error('Redirect');

const collectionPath = '/alice/c/screenwriting';

interface VideoForm {
  youtubeId: string;
  commentary: string;
  startSeconds: string;
  endSeconds: string;
}

function form(overrides: Partial<VideoForm> = {}): FormData {
  const values = {
    youtubeId: videoId,
    commentary: 'An excellent video.',
    startSeconds: '',
    endSeconds: '',
    ...overrides,
  };

  const data = new FormData();

  for (const [key, value] of Object.entries(values)) {
    data.set(key, value);
  }

  return data;
}

async function getEntries(id = collectionId) {
  const result = await db.query(
    `
      SELECT
        youtube_id AS "youtubeId",
        commentary,
        position,
        start_seconds AS "startSeconds",
        end_seconds AS "endSeconds"
      FROM curation.collection_videos
      WHERE collection_id = $1
      ORDER BY position
    `,
    [id],
  );

  return result.rows;
}

beforeEach(async () => {
  vi.clearAllMocks();

  vi.mocked(redirect).mockImplementation(() => {
    throw redirected;
  });

  vi.mocked(refreshVideoMetadata).mockResolvedValue({
    status: 'refreshed',
  });

  await seedCollections();
});

describe('addVideoToCollection', () => {
  it('adds a video to an owned collection', async () => {
    await expect(addVideoToCollection(collectionId, form())).rejects.toBe(redirected);

    expect(await getEntries()).toEqual([
      {
        youtubeId: videoId,
        commentary: 'An excellent video.',
        position: 0,
        startSeconds: null,
        endSeconds: null,
      },
    ]);

    expect(refreshVideoMetadata).toHaveBeenCalledExactlyOnceWith(videoId);
    expect(redirect).toHaveBeenCalledExactlyOnceWith(collectionPath);
  });

  it('revalidates affected collection and profile pages', async () => {
    await expect(addVideoToCollection(collectionId, form())).rejects.toBe(redirected);

    expect(revalidatePath).toHaveBeenCalledWith(collectionPath);
    expect(revalidatePath).toHaveBeenCalledWith('/alice');
    expect(revalidatePath).toHaveBeenCalledWith('/alice/collections');
  });

  it('extracts the video ID from a YouTube URL', async () => {
    const data = form({
      youtubeId: `https://youtu.be/${videoId}?si=tracking`,
    });

    await expect(addVideoToCollection(collectionId, data)).rejects.toBe(redirected);

    expect(await getEntries()).toMatchObject([{ youtubeId: videoId }]);
    expect(refreshVideoMetadata).toHaveBeenCalledExactlyOnceWith(videoId);
  });

  it('stores normalized timestamp ranges', async () => {
    const data = form({
      startSeconds: '1:30',
      endSeconds: '3m',
    });

    await expect(addVideoToCollection(collectionId, data)).rejects.toBe(redirected);

    expect(await getEntries()).toMatchObject([
      {
        startSeconds: 90,
        endSeconds: 180,
      },
    ]);
  });

  it('stores empty commentary as null', async () => {
    await expect(addVideoToCollection(collectionId, form({ commentary: '' }))).rejects.toBe(
      redirected,
    );

    expect(await getEntries()).toMatchObject([{ commentary: null }]);
  });

  it('sanitizes Markdown before storing commentary', async () => {
    const data = form({
      commentary: 'An **excellent** [video](https://example.com).',
    });

    await expect(addVideoToCollection(collectionId, data)).rejects.toBe(redirected);

    expect(await getEntries()).toMatchObject([
      {
        commentary: 'An **excellent** video.',
      },
    ]);
  });

  it('appends subsequent videos in submission order', async () => {
    await expect(addVideoToCollection(collectionId, form())).rejects.toBe(redirected);

    await expect(
      addVideoToCollection(collectionId, form({ youtubeId: otherVideoId })),
    ).rejects.toBe(redirected);

    expect(await getEntries()).toMatchObject([
      { youtubeId: videoId, position: 0 },
      { youtubeId: otherVideoId, position: 1 },
    ]);
  });

  it('rejects duplicate videos without replacing existing commentary', async () => {
    await expect(addVideoToCollection(collectionId, form())).rejects.toBe(redirected);

    vi.clearAllMocks();

    const result = await addVideoToCollection(
      collectionId,
      form({ commentary: 'Replacement commentary.' }),
    );

    expect(result).toBe('This video is already in your collection.');
    expect(await getEntries()).toMatchObject([{ commentary: 'An excellent video.' }]);

    expect(refreshVideoMetadata).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it('ignores submitted ownership, collection and position fields', async () => {
    const data = form();

    data.set('ownerId', bob);
    data.set('collectionId', otherCollectionId);
    data.set('position', '500');
    data.set('title', 'Forged metadata');

    await expect(addVideoToCollection(collectionId, data)).rejects.toBe(redirected);

    expect(await getEntries()).toMatchObject([{ position: 0 }]);
    expect(await getEntries(otherCollectionId)).toHaveLength(0);

    const stored = await db.query('SELECT title FROM curation.videos');

    expect(stored.rows).toEqual([{ title: null }]);
  });

  it('rejects malformed collection IDs before querying', async () => {
    expect(await addVideoToCollection('invalid', form())).toBe(
      'Collection not found or you do not have permission to edit it.',
    );

    expect(withDatabase).not.toHaveBeenCalled();
    expect(refreshVideoMetadata).not.toHaveBeenCalled();
  });

  it('rejects invalid videos before querying', async () => {
    expect(await addVideoToCollection(collectionId, form({ youtubeId: 'invalid' }))).toBe(
      'Enter a valid YouTube video URL or video ID.',
    );

    expect(withDatabase).not.toHaveBeenCalled();
  });

  it('rejects incorrect timestamp ranges before querying', async () => {
    const data = form({
      startSeconds: '120',
      endSeconds: '60',
    });

    expect(await addVideoToCollection(collectionId, data)).toBe(
      'The end timestamp must be later than the start timestamp.',
    );

    expect(withDatabase).not.toHaveBeenCalled();
  });

  it.each(['', bob])('rejects unauthorized additions (%s)', async (id) => {
    signInAs(id);

    expect(await addVideoToCollection(collectionId, form())).toBe(
      'Collection not found or you do not have permission to edit it.',
    );

    expect(await getEntries()).toHaveLength(0);
    expect(refreshVideoMetadata).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it('rejects additions before onboarding is complete', async () => {
    signInAs(bob);

    expect(await addVideoToCollection(otherCollectionId, form())).toBe(
      'Collection not found or you do not have permission to edit it.',
    );

    expect(await getEntries(otherCollectionId)).toHaveLength(0);
  });

  it('allows different curators to independently annotate the same video', async () => {
    await expect(addVideoToCollection(collectionId, form())).rejects.toBe(redirected);

    await db.exec(`
      UPDATE curation.profiles
      SET onboarding_completed_at = now()
      WHERE id = '${bob}';
    `);

    signInAs(bob);

    await expect(
      addVideoToCollection(
        otherCollectionId,
        form({ commentary: 'An entirely different interpretation.' }),
      ),
    ).rejects.toBe(redirected);

    expect(await getEntries()).toMatchObject([{ commentary: 'An excellent video.' }]);

    expect(await getEntries(otherCollectionId)).toMatchObject([
      { commentary: 'An entirely different interpretation.' },
    ]);

    const videos = await db.query('SELECT youtube_id FROM curation.videos');

    expect(videos.rows).toHaveLength(1);
  });

  it('rejects timestamps beyond a known video duration', async () => {
    await db.exec(`
      INSERT INTO curation.videos (youtube_id, duration_seconds)
      VALUES ('${videoId}', 60);
    `);

    expect(await addVideoToCollection(collectionId, form({ endSeconds: '90' }))).toBe(
      'The selected timestamps fall outside the video duration.',
    );

    expect(await getEntries()).toHaveLength(0);
    expect(refreshVideoMetadata).not.toHaveBeenCalled();
  });

  it('handles a direct database check violation', async () => {
    withDatabase.mockRejectedValueOnce({ code: '23514' });

    expect(await addVideoToCollection(collectionId, form())).toBe(
      'The selected timestamps fall outside the video duration.',
    );
  });

  it('does not expose unexpected database errors', async () => {
    withDatabase.mockRejectedValueOnce(new Error('Private database details'));

    expect(await addVideoToCollection(collectionId, form())).toBe(
      'Could not add the video. Please try again.',
    );

    expect(refreshVideoMetadata).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it.each(['failed', 'skipped', 'unavailable', 'superseded'] as const)(
    'preserves a successfully added video when metadata is %s',
    async (status) => {
      vi.mocked(refreshVideoMetadata).mockResolvedValueOnce({ status });

      await expect(addVideoToCollection(collectionId, form())).rejects.toBe(redirected);

      expect(await getEntries()).toHaveLength(1);
      expect(redirect).toHaveBeenCalledExactlyOnceWith(collectionPath);
    },
  );

  it('preserves a successfully added video when metadata retrieval throws', async () => {
    vi.mocked(refreshVideoMetadata).mockRejectedValueOnce(new Error('Unexpected metadata failure'));

    await expect(addVideoToCollection(collectionId, form())).rejects.toBe(redirected);

    expect(await getEntries()).toHaveLength(1);
    expect(redirect).toHaveBeenCalledExactlyOnceWith(collectionPath);
  });
});
