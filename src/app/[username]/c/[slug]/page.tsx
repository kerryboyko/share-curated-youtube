import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getCollection } from '@/collection/queries';
import { Renderer } from '@/components/Markdown/Renderer';
import { VideoList } from '@/video/components/VideoList';
import { getCollectionVideos } from '@/video/queries';

interface CollectionPageProps {
  params: Promise<{
    username: string;
    slug: string;
  }>;
}

export default async function CollectionPage({ params }: CollectionPageProps) {
  const { username, slug } = await params;
  const collection = await getCollection(username, slug);

  if (collection === undefined) {
    notFound();
  }

  const videos = await getCollectionVideos(username, slug);

  const collectionPath = `/${collection.username}/c/${collection.slug}`;

  return (
    <article>
      {collection.visibility !== 'public' ? (
        <meta name="robots" content="noindex, nofollow" />
      ) : null}

      <header>
        <h1>{collection.title}</h1>

        <p>
          Curated by{' '}
          <Link href={`/${collection.username}`}>
            {collection.displayName ?? collection.username}
          </Link>
        </p>

        {collection.isOwner ? (
          <nav aria-label="Collection management">
            <p>Visibility: {collection.visibility}</p>

            <Link href={`${collectionPath}/edit`}>Edit collection</Link>
            {' · '}
            <Link href={`${collectionPath}/add-video`}>Add video</Link>
          </nav>
        ) : null}
      </header>

      {collection.description !== null ? <Renderer markdown={collection.description} /> : null}

      <section aria-labelledby="collection-videos">
        <h2 id="collection-videos">Videos</h2>

        {videos.length > 0 ? (
          <VideoList videos={videos} />
        ) : (
          <p>This collection doesn't contain any videos yet.</p>
        )}
      </section>
    </article>
  );
}
