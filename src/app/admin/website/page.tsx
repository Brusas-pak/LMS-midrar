import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { BookOpenText, CircleHelp, ShieldCheck, Clapperboard, ExternalLink, GraduationCap, HandHeart, HeartHandshake, Images, Megaphone, MessageSquareQuote, PartyPopper, Tent } from 'lucide-react';
import { query } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { HomeEditor, type Banner } from '../homepage/HomeEditor';
import { Initiatives, type Initiative } from '../initiatives/Initiatives';
import { Instructors, type CourseOption, type InstructorRow } from './Instructors';
import { CounselingRequests, type CounselingRow } from './CounselingRequests';
import type { CounselingStatus } from '@/lib/counseling';
import { OfficialNumbers, type ReportRow } from './OfficialNumbers';
import { Campaigns, type CampaignRow } from './Campaigns';
import { Occasions, type OccasionRow } from './Occasions';
import { cleanCampaign } from '@/lib/campaign';
import { HomeItems } from './HomeItems';
import { Blogs, type BlogRow } from './Blogs';
import { blogDay } from '@/lib/blog';
import { ReviewModeration, type ModRow } from './ReviewModeration';
import type { HomeItem, HomeKind } from '@/lib/homeContent';

export const metadata = { title: 'Website settings' };

const TABS = [
  { id: 'banners', label: 'Banners', icon: Images, note: 'Pictures that slide at the top of the home page. With none, a course banner is made from your batches.' },
  { id: 'campaigns', label: 'Campaigns', icon: Tent, note: 'A page of its own for an Umrah group, an event or a product. It also shows on the home page and to every student. People send their details on WhatsApp.' },
  { id: 'occasions', label: 'Occasions', icon: PartyPopper, note: 'For a few days, petals or crescents fall when the LMS opens, with a small note: Ramadan, Eid, a new course. Nothing starts by itself. You make it, look at the preview and switch it on.' },
  { id: 'courses', label: 'Courses & popup', icon: Megaphone, note: 'Which batches the home page shows, and which ones appear in the popup.' },
  { id: 'reviews', label: 'Reviews', icon: MessageSquareQuote, note: 'Students write reviews from their own account, with stars and an optional short video. Approve the ones to show on the home page.' },
  { id: 'videos', label: 'Videos', icon: Clapperboard, note: 'YouTube videos on the home page. Paste a link; it plays on the page without leaving the site.' },
  { id: 'faqs', label: 'Questions', icon: CircleHelp, note: 'Frequently asked questions. The first six show on the home page, all of them on the FAQs page.' },
  { id: 'blogs', label: 'Blogs', icon: BookOpenText, note: 'The blog pages of the website. The newest three also show on the home page.' },
  { id: 'verify', label: 'Official numbers', icon: ShieldCheck, note: 'Visitors check here whether a WhatsApp number or caller is really Al Midrar. Switch a number off when it is no longer used.' },
  { id: 'instructors', label: 'Instructors', icon: GraduationCap, note: 'Shown on the home page. A course page shows only the teachers ticked in that batch (Course Management, open the batch, Teachers). Tick “counsellor” to offer them on the counseling page.' },
  { id: 'welfare', label: 'Welfare initiatives', icon: HeartHandshake, note: 'Shown on the home page and to students on their My Courses page.' },
  { id: 'counseling', label: 'Counseling', icon: HandHeart, note: 'Appointment requests from the counseling page. Only admins see these; reply on WhatsApp and mark each one.' },
] as const;
type Tab = (typeof TABS)[number]['id'];

async function Body({ searchParams }: { searchParams: PageProps<'/admin/website'>['searchParams'] }) {
  const user = await requireUser('admin');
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
      {tab === 'campaigns' && <CampaignsTab />}
      {tab === 'occasions' && <OccasionsTab />}
      {tab === 'courses' && <Courses />}
      {tab === 'welfare' && <Welfare canEdit={user.role === 'admin'} />}
      {tab === 'reviews' && (
        <>
          <ReviewsTab />
          <h2 className="mt-10 text-lg font-bold tracking-tight">Voices of our learners</h2>
          <p className="mb-4 mt-1 text-sm text-muted">Feedback the office adds itself. The website shows only the first name and one letter. For a heading, write it first and leave an empty line.</p>
          <ItemsTab kind="review" />
        </>
      )}
      {tab === 'blogs' && <BlogsTab />}
      {tab === 'videos' && <ItemsTab kind="video" />}
      {tab === 'faqs' && <ItemsTab kind="faq" />}
      {tab === 'verify' && <VerifyTab />}
      {tab === 'instructors' && <InstructorsTab />}
      {tab === 'counseling' && <CounselingTab />}
    </>
  );
}

async function OccasionsTab() {
  const rows = await query<Omit<OccasionRow, 'id'> & { id: string }>(
    `SELECT id, title, note, effect, link, button, to_char(starts, 'YYYY-MM-DD') AS starts, to_char(ends, 'YYYY-MM-DD') AS ends, visible,
            CASE WHEN ends < d THEN 'over' WHEN starts > d THEN 'waits' ELSE 'now' END AS time
       FROM occasions, (SELECT (now() AT TIME ZONE 'Asia/Karachi')::date AS d) t WHERE NOT archived ORDER BY starts DESC, id DESC`
  );
  return <Occasions rows={rows.map((r) => ({ ...r, id: Number(r.id) }))} />;
}

async function CampaignsTab() {
  const rows = await query<{ id: string; title: string; image_key: string | null; until: string | null; data: unknown; visible: boolean; over: boolean }>(
    `SELECT id, title, image_key, to_char(show_until, 'YYYY-MM-DD') AS until, data, visible, COALESCE(show_until < (now() AT TIME ZONE 'Asia/Karachi')::date, false) AS over
       FROM campaigns WHERE NOT archived ORDER BY sort, id DESC`
  );
  return <Campaigns rows={rows.map<CampaignRow>((r) => ({ id: Number(r.id), title: r.title, imageKey: r.image_key, showUntil: r.until ?? '', data: cleanCampaign(r.data), visible: r.visible, over: r.over }))} />;
}

async function ReviewsTab() {
  const rows = await query<{ id: string; name: string; email: string; course: string; rating: number; body: string; has_video: boolean; edited: boolean; status: ModRow['status']; updated_at: Date | string }>(
    `SELECT r.id, u.name, u.email, c.title AS course, r.rating, r.body, (r.video_key IS NOT NULL) AS has_video, (r.original_video_key IS NOT NULL) AS edited, r.status, r.updated_at
       FROM course_reviews r JOIN users u ON u.id = r.user_id
       JOIN batches b ON b.id = r.batch_id JOIN courses c ON c.id = b.course_id
      ORDER BY r.updated_at DESC LIMIT 300`
  );
  return (
    <ReviewModeration
      initial={rows.map((r) => ({
        id: Number(r.id), name: r.name, email: r.email, course: r.course, rating: Number(r.rating), body: r.body, hasVideo: r.has_video, edited: r.edited, status: r.status,
        updated: new Date(r.updated_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Karachi' }),
      }))}
    />
  );
}

async function BlogsTab() {
  const [rows, gone, now] = await Promise.all([
    query<{ id: string; slug: string; title: string; category: string; published_at: Date | string; visible: boolean; waiting: boolean }>(
      'SELECT id, slug, title, category, published_at, visible, (published_at > now()) AS waiting FROM blog_posts WHERE NOT archived ORDER BY published_at DESC, id DESC LIMIT 1000'
    ),
    query<{ id: string; title: string }>('SELECT id, title FROM blog_posts WHERE archived ORDER BY updated_at DESC LIMIT 200'),
    query<{ today: string }>("SELECT to_char(now() AT TIME ZONE 'Asia/Karachi', 'YYYY-MM-DD') AS today"),
  ]);
  const list: BlogRow[] = rows.map((r) => ({ id: Number(r.id), slug: r.slug, title: r.title, category: r.category, date: blogDay(r.published_at), visible: r.visible, waiting: r.waiting }));
  return (
    <Blogs
      rows={list}
      deleted={gone.map((r) => ({ id: Number(r.id), title: r.title }))}
      categories={[...new Set(list.map((r) => r.category).filter(Boolean))].sort()}
      today={now[0].today}
    />
  );
}

async function ItemsTab({ kind }: { kind: HomeKind }) {
  const rows = await query<{ id: string; title: string; body: string; extra: string; rating: number; sort: number; visible: boolean; video: boolean }>(
    'SELECT id, title, body, extra, rating, sort, visible, (video_key IS NOT NULL) AS video FROM home_content WHERE kind = $1 AND NOT archived ORDER BY sort, id',
    [kind]
  );
  return <HomeItems kind={kind} initial={rows.map<HomeItem>((r) => ({ ...r, id: Number(r.id), rating: Number(r.rating), sort: Number(r.sort) }))} />;
}

async function VerifyTab() {
  const [numbers, reports] = await Promise.all([
    query<{ id: string; phone: string; team: string; designation: string; whatsapp: boolean; calls: boolean; active: boolean }>(
      'SELECT id, phone, team, designation, whatsapp, calls, active FROM official_numbers ORDER BY active DESC, id'
    ),
    query<{ id: string; phone: string; note: string; status: ReportRow['status']; created_at: Date | string; count: string }>(
      `SELECT id, phone, note, status, created_at, count(*) OVER (PARTITION BY phone) AS count
         FROM number_reports ORDER BY (status = 'new') DESC, created_at DESC LIMIT 200`
    ),
  ]);
  return (
    <OfficialNumbers
      numbers={numbers.map((n) => ({ ...n, id: Number(n.id) }))}
      reports={reports.map((r) => ({
        id: Number(r.id), phone: r.phone, note: r.note, status: r.status, count: Number(r.count),
        when: new Date(r.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Karachi' }),
      }))}
    />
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

async function InstructorsTab() {
  const [rows, links, courses, gone, trainers] = await Promise.all([
    query<{ id: string; name: string; title: string; qualifications: string; bio: string; image_key: string | null; counsellor: boolean; visible: boolean; user_id: string | null }>(
      'SELECT id, name, title, qualifications, bio, image_key, counsellor, visible, user_id FROM instructors WHERE NOT archived ORDER BY sort, id'
    ),
    query<{ instructor_id: string; course_id: string }>('SELECT instructor_id, course_id FROM instructor_courses WHERE active'),
    query<{ id: string; title: string; grp: string }>(
      `SELECT c.id, c.title, q.title AS grp FROM courses c JOIN qualifications q ON q.id = c.qualification_id
        WHERE NOT c.archived AND NOT q.archived ORDER BY q.sort, q.id, c.sort, c.id`
    ),
    query<{ id: string; name: string; title: string }>('SELECT id, name, title FROM instructors WHERE archived ORDER BY name, id'),
    query<{ id: string; name: string }>("SELECT id, name FROM users WHERE role = 'trainer' AND active ORDER BY name"),
  ]);
  const list: InstructorRow[] = rows.map((r) => ({
    id: Number(r.id), name: r.name, title: r.title, qualifications: r.qualifications, bio: r.bio, imageKey: r.image_key,
    counsellor: r.counsellor, visible: r.visible, userId: r.user_id ? Number(r.user_id) : null,
    courseIds: links.filter((l) => String(l.instructor_id) === String(r.id)).map((l) => Number(l.course_id)),
  }));
  const options: CourseOption[] = courses.map((c) => ({ id: Number(c.id), title: c.title, group: c.grp }));
  return <Instructors rows={list} deleted={gone.map((r) => ({ ...r, id: Number(r.id) }))} courses={options} trainers={trainers.map((t) => ({ id: Number(t.id), name: t.name }))} />;
}

async function CounselingTab() {
  const rows = await query<{
    id: string; name: string; phone: string; email: string; kind: string; mode: string; counsellor: string | null;
    preferred: string; message: string; status: CounselingStatus; staff_note: string; created_at: string | Date;
  }>(
    `SELECT r.id, r.name, r.phone, r.email, r.kind, r.mode, i.name AS counsellor, r.preferred, r.message, r.status, r.staff_note, r.created_at
       FROM counseling_requests r LEFT JOIN instructors i ON i.id = r.instructor_id
      ORDER BY (r.status = 'new') DESC, r.id DESC LIMIT 200`
  );
  const at = (d: string | Date) =>
    new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Karachi' });
  const list: CounselingRow[] = rows.map((r) => ({
    id: Number(r.id), name: r.name, phone: r.phone, email: r.email, kind: r.kind, mode: r.mode, counsellor: r.counsellor ?? '',
    preferred: r.preferred, message: r.message, status: r.status, note: r.staff_note, at: at(r.created_at),
  }));
  return (
    <>
      <a href="/counseling" target="_blank" rel="noopener" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-dark hover:underline">
        <ExternalLink size={14} /> Open the counseling page
      </a>
      <CounselingRequests rows={list} />
    </>
  );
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
          <h1 className="site-only text-2xl font-bold tracking-tight">Website settings</h1>
          <p className="text-sm text-muted">Everything visitors and students see outside their courses, in one place.</p>
        </div>
        <a href="/" target="_blank" rel="noopener" className="btn-ghost inline-flex items-center gap-2"><ExternalLink size={15} /> Open the website</a>
      </div>
      <Suspense fallback={<div className="mt-6"><Skeleton shape="table" /></div>}>
        <Body searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}
