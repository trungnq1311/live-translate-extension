import { auth0 } from '@/lib/auth0';
import { NextResponse } from 'next/server';

export async function GET() {
  try {
    const session = await auth0.getSession();

    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Fetch user data from backend API
    const tokenSet = await auth0.getAccessToken();
    const apiResponse = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/me`, {
      headers: {
        Authorization: `Bearer ${tokenSet?.token}`,
      },
    });

    if (!apiResponse.ok) {
      // User doesn't exist in backend - create via /auth/auth0
      const createResponse = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/auth0`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          auth0Id: session.user.sub,
          email: session.user.email,
        }),
      });

      if (!createResponse.ok) {
        console.error('[API] Failed to create user in backend');
        return NextResponse.json({
          email: session.user.email,
          tier: 'free',
          target_language: 'en',
        });
      }

      const createdData = await createResponse.json();
      return NextResponse.json({
        id: createdData.user.id,
        email: createdData.user.email,
        tier: createdData.user.tier,
        target_language: createdData.user.targetLanguage,
      });
    }

    const userData = await apiResponse.json();
    return NextResponse.json(userData);
  } catch (error) {
    console.error('[API] User error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch user' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await auth0.getSession();

    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const tokenSet = await auth0.getAccessToken();

    const apiResponse = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/settings`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenSet?.token}`,
      },
      body: JSON.stringify(body),
    });

    if (!apiResponse.ok) {
      return NextResponse.json({ error: 'Failed to update settings' }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[API] Update user error:', error);
    return NextResponse.json(
      { error: 'Failed to update user' },
      { status: 500 }
    );
  }
}
