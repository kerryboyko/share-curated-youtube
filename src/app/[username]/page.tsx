import { eq, sql } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { withDatabase } from '@/db';
import { profiles } from '@/db/schema';
import { currentUserId } from '@/profile/queries';
import { signOut } from '@/app/actions';
import { Renderer } from '@/components/Markdown/Renderer';

export default async function Profile({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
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
  return (
    <section style={{ overflowWrap: 'anywhere' }}>
      <h1>{profile.displayName}</h1>
      <p>@{username}</p>
      {profile.bio !== null ? <Renderer markdown={profile.bio} /> : null}
      {profile.isOwner ? (
        <>
          <Link href={`/${username}/edit`}>Edit profile</Link>

          <Link href={`/${username}/create-collection`}>Create collection</Link>

          <form action={signOut}>
            <button>Sign out</button>
          </form>
        </>
      ) : null}
    </section>
  );
}
