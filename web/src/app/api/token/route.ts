import { Auth0Client } from '@auth0/nextjs-auth0/server';
import { NextResponse } from 'next/server';

const auth0 = new Auth0Client();

export async function GET() {
  try {
    const session = await auth0.getSession();

    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const tokenSet = await auth0.getAccessToken();

    return NextResponse.json({
      accessToken: tokenSet?.token,
    });
  } catch (error) {
    console.error('[API] Token error:', error);
    return NextResponse.json(
      { error: 'Failed to get token' },
      { status: 500 }
    );
  }
}
