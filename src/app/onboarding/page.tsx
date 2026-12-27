import { redirect } from 'next/navigation';
import { getCurrentUserProfile } from '../../profile/queries';
import { Editor } from '../../profile/editor';
import { signOut } from '../actions';

export const dynamic = 'force-dynamic';

export default async function Onboarding() {
  const profile = await getCurrentUserProfile();

  if (profile === undefined) {
    redirect('/?error=profile');
  }

  if (profile.onboardingCompletedAt !== null) {
    redirect('/' + profile.username);
  }

  const { username, displayName, bio } = profile;

  return (
    <>
      <Editor initial={{ username, displayName, bio, editing: false }} />

      <form action={signOut}>
        <button>Sign out</button>
      </form>
    </>
  );
}
