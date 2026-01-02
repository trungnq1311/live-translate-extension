import { auth0 } from '@/lib/auth0';
import { NextResponse } from 'next/server';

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
