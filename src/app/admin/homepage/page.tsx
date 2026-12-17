import { Suspense } from 'react';
import { query } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { HomeEditor, type Banner } from './HomeEditor';

export const metadata = { title: 'Home page' };

async function Content() {
  await requireUser('admin');
  const banners = await query<{ id: string; image_key: string; title: string; link: string; visible: boolean }>(
    'SELECT id, image_key, title, link, visible FROM home_banners WHERE NOT archived ORDER BY sort, id'
  );
  return (
    <HomeEditor
      banners={banners.map<Banner>((b) => ({ id: Number(b.id), key: b.image_key, title: b.title, link: b.link, visible: b.visible }))}
    />
  );
}

export default function HomePageAdmin() {
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-2xl font-bold tracking-tight">Home page</h1>
      <p className="mb-6 text-sm text-muted">
        The page visitors see before signing in. Course cards come from published and coming-soon batches (fee, duration
        and sessions are set in each batch). To announce a batch in the popup, set it to Coming soon and tick “Show in the home page popup”.{' '}
        <a href="/" target="_blank" className="font-semibold text-brand-dark hover:underline">Open the home page</a>
      </p>
      <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
        <Content />
      </Suspense>
    </div>
  );
}
