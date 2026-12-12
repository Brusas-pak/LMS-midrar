import { NextResponse, type NextRequest } from 'next/server';

// Quick check only: no session cookie → go to sign-in. Real checks happen on each page and action.
export function proxy(request: NextRequest) {
  if (!request.cookies.get('lms_session')?.value) {
    return NextResponse.redirect(new URL('/login', request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/admin/:path*', '/dashboard/:path*', '/learn/:path*'],
};
