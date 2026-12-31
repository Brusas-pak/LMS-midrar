import { NextResponse, type NextRequest } from 'next/server';
import { NEXT_COOKIE, NEXT_SECONDS, studentPage } from '@/lib/nextPage';

// Quick check only: no session cookie → go to sign-in. Real checks happen on each page and action.
export function proxy(request: NextRequest) {
  const signedIn = Boolean(request.cookies.get('lms_session')?.value);
  const response = signedIn ? NextResponse.next() : NextResponse.redirect(new URL('/login', request.url));
  // The last page asked for as a whole page (an email link, the address bar) is remembered, so signing in leads back
  // to it. Also with a cookie, because that session may have ended on the server. Signing out forgets it.
  // Not by Sec-Fetch headers: the service worker asks for pages itself, and then they look like any other request.
  const h = request.headers;
  if (request.method === 'GET' && !h.has('rsc') && !h.has('next-router-prefetch') && h.get('accept')?.includes('text/html')) {
    const page = studentPage(request.nextUrl.pathname + request.nextUrl.search);
    if (page) {
      response.cookies.set(NEXT_COOKIE, page, { httpOnly: true, sameSite: 'lax', secure: request.nextUrl.protocol === 'https:', path: '/', maxAge: NEXT_SECONDS });
    }
  }
  return response;
}

export const config = {
  matcher: ['/admin/:path*', '/dashboard/:path*', '/learn/:path*'],
};
