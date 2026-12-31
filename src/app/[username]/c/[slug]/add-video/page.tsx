import { notFound } from 'next/navigation';
import { getCollection } from '@/collection/queries';
import { VideoEditor } from '@/video/editor';

interface AddVideoPageProps {
  params: Promise<{
    username: string;
    slug: string;
  }>;
}

export const metadata = {
  title: 'Add a video',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AddVideoPage({ params }: AddVideoPageProps) {
  const { username, slug } = await params;
  const collection = await getCollection(username, slug);

  if (collection === undefined || !collection.isOwner) {
    notFound();
  }

  return (
    <VideoEditor
      collectionId={collection.id}
      collectionTitle={collection.title}
      username={collection.username}
      slug={collection.slug}
    />
  );
}
