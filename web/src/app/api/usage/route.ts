import { Auth0Client } from '@auth0/nextjs-auth0/server';
import { NextResponse } from 'next/server';

const auth0 = new Auth0Client();

export async function GET() {
  try {
    const session = await auth0.getSession();

    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Fetch usage from backend API
    const tokenSet = await auth0.getAccessToken();
    const apiResponse = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/usage`, {
      headers: {
        Authorization: `Bearer ${tokenSet?.token}`,
      },
    });

    if (!apiResponse.ok) {
      return NextResponse.json({ error: 'Failed to fetch usage' }, { status: 500 });
    }

    const usage = await apiResponse.json();
    return NextResponse.json(usage);
  } catch (error) {
    console.error('[API] Usage error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch usage' },
      { status: 500 }
    );
  }
}
