import { notFound, redirect } from 'next/navigation';
import { getCurrentUserProfile } from '../../../profile/queries';
import { Editor } from '../../../profile/editor';

export default async function EditProfile({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const profile = await getCurrentUserProfile();

  if (profile === undefined || profile.username !== username) {
    notFound();
  }

  if (profile.onboardingCompletedAt === null) {
    redirect('/onboarding');
  }

  const { displayName, bio } = profile;

  return <Editor initial={{ username, displayName, bio, editing: true }} />;
}
