import { notFound, redirect } from 'next/navigation';
import { CollectionEditor } from '@/collection/editor';
import { getCurrentUserProfile } from '@/profile/queries';

interface CreateCollectionPageProps {
  params: Promise<{
    username: string;
  }>;
}

export default async function CreateCollectionPage({ params }: CreateCollectionPageProps) {
  const { username } = await params;
  const profile = await getCurrentUserProfile();

  if (profile === undefined || profile.username !== username) {
    notFound();
  }

  if (profile.onboardingCompletedAt === null) {
    redirect('/onboarding');
  }

  return <CollectionEditor username={profile.username} />;
}
