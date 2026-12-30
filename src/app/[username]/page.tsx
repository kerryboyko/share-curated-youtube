import { eq, sql } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { withDatabase } from '@/db';
import { profiles } from '@/db/schema';
import { currentUserId } from '@/profile/queries';
import { signOut } from '@/app/actions';
import { Renderer } from '@/components/Markdown/Renderer';
import { CollectionList } from '@/collection/list';
import { getPublicCollections } from '@/collection/queries';

interface ProfilePageProps {
  params: Promise<{ username: string }>;
}

export default async function Profile({ params }: ProfilePageProps) {
  const { username } = await params;

  // TODO: REFACTOR: Eventually, we'll extract that profile lookup into src/profile/queries.ts as getPublicProfile().
  const [profile] = await withDatabase((tx) =>
    tx
      .select({
        displayName: profiles.displayName,
        bio: profiles.bio,
        onboardingCompletedAt: profiles.onboardingCompletedAt,
        isOwner: sql<boolean>`coalesce(${profiles.id} = ${currentUserId}, false)`,
      })
      .from(profiles)
      .where(eq(profiles.username, username))
      .limit(1),
  );
  if (profile === undefined || profile.onboardingCompletedAt === null) {
    notFound();
  }

  const publicCollections = await getPublicCollections(username);

  return (
    <>
      <section style={{ overflowWrap: 'anywhere' }}>
        <h1>{profile.displayName}</h1>

        <p>@{username}</p>

        {profile.bio !== null ? <Renderer markdown={profile.bio} /> : null}

        {profile.isOwner ? (
          <>
            <nav aria-label="Profile management">
              <Link href={`/${username}/edit`}>Edit profile</Link>

              <Link href={`/${username}/create-collection`}>Create collection</Link>

              <Link href={`/${username}/collections`}>Manage collections</Link>

              <form action={signOut}>
                <button>Sign out</button>
              </form>
            </nav>
          </>
        ) : null}
      </section>
      <section aria-labelledby="public-collections">
        <h2 id="public-collections">Collections</h2>

        <CollectionList username={username} collections={publicCollections} />
      </section>
    </>
  );
}
