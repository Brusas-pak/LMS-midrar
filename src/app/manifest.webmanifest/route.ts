/**
 * Only an iPhone or iPad may put the site on its Home Screen as an app: there is no iPhone app yet, and Apple allows
 * notifications only that way. Everywhere else `display: browser` ends the old "Install app" of Chrome and Edge,
 * because Android has its own app (/download).
 */
export function GET(req: Request) {
  const ua = req.headers.get('user-agent') ?? '';
  // An iPad calls itself a Mac; Safari on a real Mac gets the same answer.
  const apple = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && !/Chrome|Chromium|Edg|Firefox/.test(ua));
  return Response.json(
    {
      id: '/dashboard',
      name: 'Al Midrar LMS',
      short_name: 'Al Midrar',
      description: 'Your Al Midrar classes, recordings, exams and certificates.',
      start_url: apple ? '/dashboard?source=app' : '/',
      scope: '/',
      display: apple ? 'standalone' : 'browser',
      background_color: '#ffffff',
      theme_color: '#f48a33',
      icons: [
        { src: '/app/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/app/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: '/app/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'private, no-store', Vary: 'User-Agent' } }
  );
}
