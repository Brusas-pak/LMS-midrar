import type { MetadataRoute } from 'next';

/** Makes the LMS installable on phones and computers (Android, iPhone, Windows, Mac), like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/dashboard',
    name: 'Al Midrar LMS',
    short_name: 'Al Midrar',
    description: 'Your Al Midrar classes, recordings, exams and certificates.',
    start_url: '/dashboard?source=app',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#ffffff',
    theme_color: '#f48a33',
    categories: ['education'],
    icons: [
      { src: '/app/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/app/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/app/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'My courses', url: '/dashboard', icons: [{ src: '/app/icon-192.png', sizes: '192x192' }] },
      { name: 'Certificates', url: '/dashboard/certificates', icons: [{ src: '/app/icon-192.png', sizes: '192x192' }] },
    ],
  };
}
