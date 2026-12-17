import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ExternalLink, HeartHandshake, Images, Megaphone } from 'lucide-react';
import { query } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { HomeEditor, type Banner } from '../homepage/HomeEditor';
import { Initiatives, type Initiative } from '../initiatives/Initiatives';

export const metadata = { title: 'Website settings' };

const TABS = [
  { id: 'banners', label: 'Banners', icon: Images, note: 'Pictures that slide at the top of the home page. With none, a course banner is made from your batches.' },
  { id: 'courses', label: 'Courses & popup', icon: Megaphone, note: 'Which batches the home page shows, and which ones appear in the popup.' },
  { id: 'welfare', label: 'Welfare initiatives', icon: HeartHandshake, note: 'Shown to students as a slider on their My Courses page.' },
] as const;
type Tab = (typeof TABS)[number]['id'];

async function Body({ searchParams }: { searchParams: PageProps<'/admin/website'>['searchParams'] }) {
  const user = await requireUser('admin', 'trainer');
  const raw = (await searchParams).tab;
  const tab: Tab = TABS.some((t) => t.id === raw) ? (raw as Tab) : user.role === 'admin' ? 'banners' : 'welfare';
  if (user.role !== 'admin' && tab !== 'welfare') redirect('/admin/website?tab=welfare');
  const tabs = user.role === 'admin' ? TABS : TABS.filter((t) => t.id === 'welfare');
  const now = TABS.find((t) => t.id === tab)!;

  return (
    <>
      <nav className="mt-6 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tabs.map(({ id, label, icon: Icon }) => (
          <Link
            key={id}
            href={`/admin/website?tab=${id}`}
            aria-current={id === tab ? 'page' : undefined}
            className={`relative flex shrink-0 items-center gap-2 px-4 pb-3 pt-1 text-sm font-semibold transition-colors ${id === tab ? 'text-ink' : 'text-muted hover:text-ink'}`}
          >
            <Icon size={16} /> {label}
            {id === tab && <span className="absolute inset-x-2 -bottom-px h-[3px] rounded-full bg-brand" />}
          </Link>
        ))}
      </nav>
      <p className="mb-5 mt-4 text-sm text-muted">{now.note}</p>
      {tab === 'banners' && <Banners />}
      {tab === 'courses' && <Courses />}
      {tab === 'welfare' && <Welfare canEdit={user.role === 'admin'} />}
    </>
  );
}

async function Banners() {
  const banners = await query<{ id: string; image_key: string; title: string; link: string; visible: boolean }>(
    'SELECT id, image_key, title, link, visible FROM home_banners WHERE NOT archived ORDER BY sort, id'
  );
  return <HomeEditor banners={banners.map<Banner>((b) => ({ id: Number(b.id), key: b.image_key, title: b.title, link: b.link, visible: b.visible }))} />;
}

async function Welfare({ canEdit }: { canEdit: boolean }) {
  const rows = await query<{ id: string; title: string; summary: string; details: string; image_key: string | null; link_url: string | null; visible: boolean }>(
    'SELECT id, title, summary, details, image_key, link_url, visible FROM initiatives WHERE NOT archived ORDER BY sort, id'
  );
  const list: Initiative[] = rows.map((r) => ({
    id: Number(r.id), title: r.title, summary: r.summary, details: r.details, imageKey: r.image_key, linkUrl: r.link_url ?? '', visible: r.visible,
  }));
  return <Initiatives rows={list} canEdit={canEdit} />;
}

/** Read-only overview: what the public sees, with a link to each batch's settings. */
async function Courses() {
  const rows = await query<{ id: string; title: string; course: string; status: string; in_popup: boolean; price: string; duration: string; sessions: number | null }>(
    `SELECT b.id, b.title, c.title AS course, b.status, b.in_popup, b.price, b.duration, b.sessions
       FROM batches b JOIN courses c ON c.id = b.course_id
      WHERE NOT b.archived AND NOT c.archived AND b.status IN ('published', 'coming_soon')
      ORDER BY (b.status = 'coming_soon') DESC, b.id DESC`
  );
  if (!rows.length) return <p className="card p-6 text-sm text-muted">No published or coming-soon batches yet.</p>;
  return (
    <div className="card overflow-hidden">
      <table className="w-full text-sm">
        <thead className="bg-paper text-left text-xs uppercase tracking-wide text-muted">
          <tr><th className="px-4 py-3">Batch</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Fee · duration · sessions</th><th className="px-4 py-3">Popup</th><th /></tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => {
            const missing = !r.price || !r.duration || !r.sessions;
            return (
              <tr key={r.id}>
                <td className="px-4 py-3"><p className="font-semibold">{r.course}</p><p className="text-xs text-muted">{r.title}</p></td>
                <td className="px-4 py-3">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${r.status === 'coming_soon' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>
                    {r.status === 'coming_soon' ? 'Coming soon' : 'Published'}
                  </span>
                </td>
                <td className="px-4 py-3">
                  {missing ? <span className="text-xs font-semibold text-amber-700">Missing: {[!r.price && 'fee', !r.duration && 'duration', !r.sessions && 'sessions'].filter(Boolean).join(', ')}</span>
                    : <span className="text-muted">{r.price} · {r.duration} · {r.sessions}</span>}
                </td>
                <td className="px-4 py-3">{r.in_popup ? <span className="font-semibold text-brand">In popup</span> : <span className="text-muted">—</span>}</td>
                <td className="px-4 py-3 text-right"><Link href={`/admin/batches/${r.id}?edit=1`} className="font-semibold text-brand-dark hover:underline">Settings</Link></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="border-t border-line bg-paper px-4 py-3 text-xs text-muted">To put a batch in the popup: open its settings, set Coming soon, tick “Show in the home page popup”.</p>
    </div>
  );
}

export default function WebsitePage(props: PageProps<'/admin/website'>) {
  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Website settings</h1>
          <p className="text-sm text-muted">Everything visitors and students see outside their courses, in one place.</p>
        </div>
        <a href="/" target="_blank" rel="noopener" className="btn-ghost inline-flex items-center gap-2"><ExternalLink size={15} /> Open the website</a>
      </div>
      <Suspense fallback={<p className="mt-6 text-sm text-muted">Loading…</p>}>
        <Body searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}
