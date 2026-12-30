import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { CollectionList } from '@/collection/list';
import { getCurrentUserCollections } from '@/collection/queries';
import { getCurrentUserProfile } from '@/profile/queries';

interface CollectionManagementPageProps {
  params: Promise<{
    username: string;
  }>;
}

export const metadata = {
  title: 'Manage collections | Share Curated YouTube',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function CollectionManagementPage({ params }: CollectionManagementPageProps) {
  const { username } = await params;
  const profile = await getCurrentUserProfile();

  if (profile === undefined || profile.username !== username) {
    notFound();
  }

  if (profile.onboardingCompletedAt === null) {
    redirect('/onboarding');
  }

  const collections = await getCurrentUserCollections();

  return (
    <>
      <h1>Manage collections</h1>

      <nav aria-label="Collection management">
        <Link href={`/${username}`}>View profile</Link>

        <Link href={`/${username}/create-collection`}>Create collection</Link>
      </nav>

      <section aria-labelledby="your-collections">
        <h2 id="your-collections">Your collections</h2>

        <CollectionList username={username} collections={collections} management />
      </section>
    </>
  );
}
