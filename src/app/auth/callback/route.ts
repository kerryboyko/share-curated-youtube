import { redirect } from 'next/navigation';
import { authClient } from '../../../server';
import { settings } from '../../../config';

export async function GET(request: Request) {
  const code = new URL(request.url).searchParams.get('code');
  if (code && settings()) {
    const client = await authClient();
    const { error } = await client.auth.exchangeCodeForSession(code);
    if (!error) {
      redirect('/');
    }
  }
  redirect('/?error=callback');
}
