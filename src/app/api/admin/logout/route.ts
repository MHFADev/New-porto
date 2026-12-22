import { NextRequest } from 'next/server';

/** Clear the admin session cookie. Same name/path/flags as login sets,
 *  with Max-Age=0 so the browser drops it immediately. */
export async function POST(req: NextRequest) {
  const secure =
    req.headers.get('x-forwarded-proto') === 'https' || process.env.NODE_ENV === 'production'
      ? '; Secure'
      : '';
  return Response.json(
    { ok: true },
    {
      headers: {
        'Set-Cookie': `admin_token=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`,
        'Cache-Control': 'no-store',
      },
    },
  );
}
