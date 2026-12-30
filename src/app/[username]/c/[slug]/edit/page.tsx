import { notFound } from 'next/navigation';
import { CollectionEditor } from '@/collection/editor';
import { getCollection } from '@/collection/queries';

interface EditCollectionPageProps {
  params: Promise<{
    username: string;
    slug: string;
  }>;
}

export default async function EditCollectionPage({ params }: EditCollectionPageProps) {
  const { username, slug } = await params;
  const collection = await getCollection(username, slug);

  if (collection === undefined || !collection.isOwner) {
    notFound();
  }

  return (
    <CollectionEditor
      username={collection.username}
      collection={{
        id: collection.id,
        title: collection.title,
        slug: collection.slug,
        description: collection.description,
        visibility: collection.visibility,
      }}
    />
  );
}
