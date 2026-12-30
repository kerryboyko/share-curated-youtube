import Link from 'next/link';
import type { collections } from '@/db/schema';
import { Renderer } from '@/components/Markdown/Renderer';

type CollectionSummary = Pick<
  typeof collections.$inferSelect,
  'id' | 'title' | 'slug' | 'description' | 'visibility'
>;

interface CollectionListProps {
  username: string;
  collections: CollectionSummary[];
  management?: boolean;
}

/* A note about the "management" prop. That determines what controls are displayed. But authorization remains the responsibility
of the server page and DB queries. 

We should never retrieve private collections for a public listing and then rely on React to hide them. 
*/
export function CollectionList({ username, collections, management = false }: CollectionListProps) {
  if (collections.length === 0) {
    return (
      <p>
        {management
          ? 'You haven’t created any collections yet.'
          : 'This curator hasn’t published any collections yet.'}
      </p>
    );
  }

  return (
    <ul>
      {collections.map((collection) => {
        const url = `/${username}/c/${collection.slug}`;

        return (
          <li key={collection.id}>
            <article>
              <h3>
                <Link href={url}>{collection.title}</Link>
              </h3>

              {management ? (
                <>
                  <p>Visibility: {collection.visibility}</p>

                  <Link href={`${url}/edit`} aria-label={`Edit ${collection.title}`}>
                    Edit collection
                  </Link>
                </>
              ) : null}

              {collection.description !== null ? (
                <details>
                  <summary>Collection description</summary>
                  <Renderer markdown={collection.description} />
                </details>
              ) : null}
            </article>
          </li>
        );
      })}
    </ul>
  );
}
