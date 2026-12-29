import { redirect } from 'next/navigation';
import { getCurrentUserProfile } from '../profile/queries';
import { settings } from '../config';
import { authClient } from '../server';
import { signIn, signOut } from './actions';

export const dynamic = 'force-dynamic';

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (!settings()) {
    return (
      <p>
        To enable sign-in, set the Supabase URL and publishable key in .env.local and restart
        Next.js.
      </p>
    );
  }
  const client = await authClient(true);
  const { data } = await client.auth.getClaims();
  const user = data?.claims;
  const { error } = await searchParams;
  if (user && !error) {
    const profile = await getCurrentUserProfile();
    if (profile) {
      redirect(profile.onboardingCompletedAt ? '/' + profile.username : '/onboarding');
    }
  }
  return (
    <>
      <h1>Share a collection of videos.</h1>
      {user ? <p>Signed in as {user.email}</p> : null}
      {error ? <p role="alert">Authentication failed. Please try again.</p> : null}
      <form action={user ? signOut : signIn}>
        <button>{user ? 'Sign out' : 'Sign in with Google'}</button>
      </form>
    </>
  );
}
