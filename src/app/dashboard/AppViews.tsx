import type { ReactNode } from 'react';
import Link from 'next/link';
import { ClassHere } from '@/components/ClassHere';
import { LiveWatch } from '@/components/LiveWatch';
import { Award, BellRing, BookOpen, ChevronRight, ClipboardCheck, FileSignature, HeartHandshake, Layers, LifeBuoy, Lock, Megaphone, MessageCircleHeart, Newspaper, PlayCircle, Video } from 'lucide-react';
import type { CurrentUser } from '@/lib/auth';
import type { MyBatch } from '@/lib/access';
import type { latestPosts } from '@/lib/blog';
import type { Ev, StudentReminders } from '@/lib/reminders';
import { waitingCount } from '@/lib/reminders';
import { BellCount } from '@/components/waiting';
import { query } from '@/lib/db';
import { formatClassTime } from '@/lib/live';
import { AutoSlide } from '@/components/AutoSlide';
import { BatchCover } from '@/components/BatchCover';
import { nextClassOf } from '@/components/NextClass';
import type { NoticeItem } from '@/components/NoticeCard';
import { CardDeck } from '@/components/CardDeck';
import { CampaignCards } from '@/components/CampaignCards';
import type { CampaignCard } from '@/lib/campaign';
import { OpenCards } from '@/components/OpenCard';
import { StartsIn } from '@/components/StartsIn';
import { UserAvatar } from '@/components/UserAvatar';
import { NoteRow, NoticeRow, clock } from './AppRows';
import { JoinCard, day, type JoinBatch } from './JoinCard';
import { MoreTime } from './MoreTime';

/*
 * Home, Courses and Explore as the phone app shows them (inside .app-only). The website keeps its one long page.
 * Everything here comes from the same rows of the signed-in student that the website page reads.
 */

export type View = 'home' | 'courses' | 'explore' | 'reminders';
type Extras = { offers: CampaignCard[]; soon: JoinBatch[]; more: JoinBatch[]; initiatives: Initiative[]; posts: Awaited<ReturnType<typeof latestPosts>> };
export type Progress = { done: number; total: number };

const todayText = () => new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Karachi' }).format(new Date());
const isOpen = (b: MyBatch) => b.enrollment === 'open' && b.status !== 'coming_soon';
const Bar = ({ pct }: { pct: number }) => (
  <span className="ap-bar"><i className="progress-fill" style={{ '--w': `${pct}%` } as React.CSSProperties} /></span>
);

/** One class of today as a card of the deck: to join now, later today, or over. */
function ClassCard({ c }: { c: Ev }) {
  const href = `/learn/${c.batch_id}/live/${c.id}`;
  const now = c.status === 'live' || c.status === 'waiting';
  const late = c.status === 'waiting' && isPast(c.start_at);
  return (
    <article className="ap-hero" data-over={c.status === 'ended' ? '' : undefined}>
      <LiveWatch id={c.id} status={c.status} />
      <div className="flex min-h-6 items-center justify-between gap-2">
        <span className={`ap-pill ${c.status === 'live' ? 'bg-[#c02626] text-white' : c.status === 'ended' ? 'bg-white/15 text-white' : 'bg-brand text-night'}`}>
          {c.status === 'live' ? <><span className="live-dot bg-white" /> Live now</> : late ? 'Waiting for the teacher' : c.status === 'waiting' ? 'Starting soon' : c.status === 'ended' ? 'Class over' : 'Today'}
        </span>
        {c.status === 'upcoming' && <StartsIn at={c.opens_at} label="Join opens in" className="!px-0 !text-[13px] !text-white/80" />}
      </div>
      <h2 dir="auto" className="line-clamp-2">{c.title}</h2>
      <p className="line-clamp-1">{c.batch}</p>
      <p className="font-semibold !text-white">Today, {clock(c.start_at)}</p>
      <div className="mt-auto pt-4">
        {now ? (
          <ClassHere id={c.id}>
            <Link href={href} className="btn-primary min-h-12 w-full justify-center text-[15px]"><Video size={19} /> Join class</Link>
          </ClassHere>
        ) : (
          <Link href={href} className="ap-hero-btn min-h-12 w-full justify-center">{c.status === 'ended' ? 'See class' : `Join opens at ${clock(c.opens_at)}`}</Link>
        )}
      </div>
    </article>
  );
}

const isPast = (iso: string) => new Date(iso).getTime() < Date.now();

/** What Al Midrar offers besides the student's own courses: pictures that move by themselves, one tap from Home. */
export type ExploreItem = { key: string; href: string; kind: string; title: string; image: ReactNode };

function ExploreCard({ x }: { x: ExploreItem }) {
  return (
    <Link href={x.href} className="ap-exp tap">
      <span className="ap-exp-pic">{x.image}</span>
      <span className="ap-exp-text"><small>{x.kind}</small><b dir="auto">{x.title}</b></span>
    </Link>
  );
}

const Pic = ({ src }: { src: string }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" />
);

/** One of each kind in turn, so welfare, courses, articles and offers all show within the first few cards. */
export function exploreItems({ offers, soon, more, initiatives, posts }: Extras): ExploreItem[] {
  const kinds: ExploreItem[][] = [
    offers.slice(0, 3).map((c) => ({ key: `o${c.id}`, href: `/offers/${c.id}`, kind: 'Special offer', title: [c.title, c.accent].filter(Boolean).join(' '), image: c.image ? <Pic src={`/api/offers/${c.id}`} /> : <Megaphone size={30} /> })),
    initiatives.slice(0, 5).map((w) => ({ key: `w${w.id}`, href: `/dashboard/initiatives/${w.id}`, kind: 'Welfare', title: w.title, image: w.image_key ? <Pic src={`/api/img/${w.image_key.replace(/^images\//, '')}`} /> : <HeartHandshake size={30} /> })),
    [...soon.slice(0, 2).map((b) => ({ b, kind: 'Starting soon' })), ...more.slice(0, 3).map((b) => ({ b, kind: 'Course' }))].map(({ b, kind }) => ({ key: `b${b.id}`, href: `/courses/${b.id}`, kind, title: b.course, image: <BatchCover id={b.id} title="" coverKey={b.cover_key} className="h-full w-full" /> })),
    posts.slice(0, 3).map((p) => ({ key: `p${p.id}`, href: `/blog/${p.slug}`, kind: 'Article', title: p.title, image: p.file ? <Pic src={`/api/blog/${p.id}/${p.file}`} /> : <Newspaper size={30} /> })),
    [{ key: 'counseling', href: '/counseling', kind: 'Counseling', title: 'Private help, online or in person', image: <MessageCircleHeart size={30} /> }],
  ];
  const out: ExploreItem[] = [];
  for (let i = 0; i < 5; i++) for (const k of kinds) if (k[i]) out.push(k[i]);
  return out;
}

export async function AppHome({ user, r, notices, current, progress, explore }: { user: CurrentUser; r: StudentReminders; notices: NoticeItem[]; current: MyBatch[]; progress: Map<string, Progress>; explore: ExploreItem[] }) {
  const open = current.filter(isOpen);
  const ids = open.map((b) => Number(b.id));
  // Today's classes: running ones first, then those about to start (the newest first), later ones, and the ones that are over.
  const soonest = [...r.live].sort((a, b) => Number(b.status === 'live') - Number(a.status === 'live') || b.start_at.localeCompare(a.start_at));
  const hero = soonest[0] ?? r.upcoming[0];
  const [later, watching, decks] = await Promise.all([
    hero ? null : nextClassOf(user.id, 'student', r.past.map((c) => c.id).join()),
    ids.length
      ? query<{ id: string; title: string; batch_id: string; last_position: number; duration_sec: number }>(
          `SELECT a.id, a.title, s.batch_id, w.last_position, w.duration_sec
             FROM watch_progress w JOIN activities a ON a.id = w.activity_id AND a.visible AND NOT a.archived AND a.kind IN ('video', 'audio')
             JOIN sections x ON x.id = a.section_id AND NOT x.archived JOIN subjects s ON s.id = x.subject_id AND NOT s.archived
            WHERE w.user_id = $1 AND s.batch_id = ANY($2::bigint[]) AND NOT w.completed AND w.duration_sec > 0 AND w.last_position > 5
            ORDER BY w.updated_at DESC LIMIT 2`,
          [user.id, ids]
        )
      : [],
    ids.length
      ? query<{ batch_id: string; subject_id: string }>(
          `SELECT s.batch_id, s.id AS subject_id FROM flashcards f JOIN subjects s ON s.id = f.subject_id AND NOT s.archived
            WHERE s.batch_id = ANY($1::bigint[]) AND NOT f.archived ORDER BY f.id DESC LIMIT 1`,
          [ids]
        )
      : [],
  ]);
  const main = hero?.batch_id ?? later?.batch_id ?? open[0]?.id;
  const study = r.notes.find((n) => n.cat === 'study')?.href ?? (decks[0] ? `/learn/${decks[0].batch_id}/cards?subject=${decks[0].subject_id}` : null);
  const exam = r.notes.find((n) => n.cat === 'exam')?.href ?? (main ? `/learn/${main}?tab=exams` : null);
  const quick = [
    study ? { href: study, label: 'Flashcards', icon: Layers, tone: 'bg-violet-50 text-violet-700' } : { href: '/dashboard/lor', label: 'Letter', icon: FileSignature, tone: 'bg-violet-50 text-violet-700' },
    exam ? { href: exam, label: 'Exams', icon: ClipboardCheck, tone: 'bg-blue-50 text-blue-700' } : { href: '/dashboard?view=explore', label: 'Explore', icon: BookOpen, tone: 'bg-blue-50 text-blue-700' },
    { href: '/dashboard/certificates', label: 'Certificates', icon: Award, tone: 'ap-soft' },
    { href: '/dashboard/support', label: 'Help', icon: LifeBuoy, tone: 'bg-emerald-50 text-emerald-700' },
  ];
  const cover = new Map(current.map((b) => [String(b.id), b]));
  const cards = [
    ...[...soonest, ...r.upcoming].map((c) => ({ key: c.id, node: <ClassCard c={c} /> })),
    ...(later ? [{ key: `later-${later.id}`, node: (
      <article className="ap-hero">
        <span className="ap-pill self-start bg-brand text-night">Next class</span>
        <h2 dir="auto" className="line-clamp-2">{later.title}</h2>
        <p className="line-clamp-1">{later.batch}</p>
        <p className="font-semibold !text-white">{formatClassTime(later.start_at)}</p>
      </article>
    ) }] : []),
    ...r.past.map((c) => ({ key: c.id, node: <ClassCard c={c} /> })),
  ];
  const classes = r.live.length + r.upcoming.length;
  const notes = r.notes.slice(0, 4);
  const waiting = waitingCount(r);
  return (
    <div className="stack">
      <header className="ap-hello">
        <Link href="/dashboard/profile" aria-label="Profile" className="tap"><UserAvatar id={user.id} name={user.name} photo={user.photo} className="h-12 w-12 text-base" /></Link>
        <div className="min-w-0 flex-1">
          <p>Assalam u alaikum</p>
          <h1 className="truncate" dir="auto">{user.name.trim().split(/\s+/)[0] || user.name}</h1>
        </div>
        <Link href="/dashboard?view=reminders" aria-label="Reminders" className="tap relative grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line bg-surface">
          <BellRing size={19} />
          <BellCount />
        </Link>
      </header>
      <p className="ap-day"><b>{todayText()}</b><span>{classes ? `${classes} ${classes === 1 ? 'class' : 'classes'} ${r.past.length ? 'left ' : ''}today` : r.past.length ? 'Classes are over for today' : 'No class today'}</span></p>

      <OpenCards list={r.open} className="mb-3" />
      {cards.length > 0 ? (
        <CardDeck cards={cards} label="Your classes" />
      ) : (
        <section className="card flex items-center gap-3 p-4">
          <span className="ap-ic ap-soft"><Video size={20} /></span>
          <p className="min-w-0 flex-1 text-sm"><b className="block font-semibold">{open.length ? 'No live class this week' : 'No courses yet'}</b><span className="text-muted">{open.length ? 'Your recordings and notes are in Courses.' : 'The office will add you to your course.'}</span></p>
        </section>
      )}

      <nav className="mt-4 grid grid-cols-4 gap-2" aria-label="Shortcuts">
        {quick.map(({ href, label, icon: Icon, tone }) => (
          <Link key={label} href={href} className="tap grid justify-items-center gap-1.5 text-xs font-semibold">
            <span className={`grid h-14 w-14 place-items-center rounded-[18px] ${tone}`}><Icon size={22} /></span>
            {label}
          </Link>
        ))}
      </nav>

      {watching.length > 0 ? (
        <>
          <h2 className="ap-h">Continue watching</h2>
          <div className="card divide-y divide-line overflow-hidden">
            {watching.map((w) => {
              const b = cover.get(String(w.batch_id));
              const left = Math.max(1, Math.ceil((w.duration_sec - w.last_position) / 60));
              return (
                <Link key={w.id} href={`/learn/${w.batch_id}/watch/${w.id}`} className="ap-row">
                  <span className="ap-thumb"><BatchCover id={w.batch_id} title="" coverKey={b?.cover_key} className="h-full w-full" /><i><PlayCircle size={22} /></i></span>
                  <span className="ap-text">
                    <b dir="auto">{w.title}</b>
                    <small>{left} min left</small>
                    <Bar pct={Math.min(100, Math.round((w.last_position / w.duration_sec) * 100))} />
                  </span>
                </Link>
              );
            })}
          </div>
        </>
      ) : open.length > 0 ? (
        <>
          <h2 className="ap-h">My courses <Link href="/dashboard?view=courses">See all</Link></h2>
          <div className="card divide-y divide-line overflow-hidden">
            {open.slice(0, 3).map((b) => <CourseRow key={b.id} b={b} p={progress.get(String(b.id))} />)}
          </div>
        </>
      ) : null}

      {explore.length > 0 && (
        <>
          <h2 className="ap-h">Explore Al Midrar <Link href="/dashboard?view=explore">See all</Link></h2>
          <AutoSlide label="Explore Al Midrar">{explore.map((x) => <ExploreCard key={x.key} x={x} />)}</AutoSlide>
        </>
      )}

      {(notices.length > 0 || notes.length > 0) && (
        <>
          <h2 className="ap-h">For you {r.notes.length > notes.length && <Link href="/dashboard?view=reminders">See all {waiting}</Link>}</h2>
          <div className="card divide-y divide-line overflow-hidden">
            {notices.map((n) => <NoticeRow key={n.id} n={n} />)}
            {notes.map((n) => <NoteRow key={n.key} n={n} />)}
          </div>
        </>
      )}
    </div>
  );
}

function Segments({ on }: { on: 'courses' | 'explore' }) {
  return (
    <nav className="ap-seg" aria-label="Courses">
      <Link href="/dashboard?view=courses" aria-current={on === 'courses' ? 'true' : undefined} replace>My courses</Link>
      <Link href="/dashboard?view=explore" aria-current={on === 'explore' ? 'true' : undefined} replace>Explore</Link>
    </nav>
  );
}

function CourseRow({ b, p }: { b: MyBatch; p?: Progress }) {
  const open = isOpen(b);
  const pct = p?.total ? Math.round((p.done / p.total) * 100) : null;
  const body = (
    <>
      <span className="ap-thumb"><BatchCover id={b.id} title="" coverKey={b.cover_key} className="h-full w-full" /></span>
      <span className="ap-text">
        <b dir="auto">{b.course}</b>
        <small>{b.enrollment === 'blocked' ? 'Access stopped, contact the office' : b.status === 'coming_soon' ? `${b.title} · Coming soon` : pct === null ? b.title : `${b.title} · ${pct}% watched`}</small>
        {open && b.expires_at && <small>Access until {day(b.expires_at)}</small>}
        {open && pct !== null && <Bar pct={pct} />}
      </span>
      {open ? <ChevronRight size={18} /> : b.enrollment === 'blocked' ? <Lock size={17} /> : null}
    </>
  );
  return open ? <Link href={`/learn/${b.id}`} className="ap-row">{body}</Link> : <div className="ap-row opacity-75">{body}</div>;
}

export function AppCourses({ current, expired, progress }: { current: MyBatch[]; expired: MyBatch[]; progress: Map<string, Progress> }) {
  return (
    <div className="stack">
      <Segments on="courses" />
      {current.length ? (
        <div className="card divide-y divide-line overflow-hidden">
          {current.map((b) => <CourseRow key={b.id} b={b} p={progress.get(String(b.id))} />)}
        </div>
      ) : (
        <div className="card px-5 py-10 text-center">
          <PlayCircle className="mx-auto text-brand" size={30} />
          <p className="mt-2 font-semibold">No courses yet</p>
          <p className="text-sm text-muted">The office will add you to your course.</p>
          <Link href="/dashboard?view=explore" replace className="btn-primary mt-4">See all courses</Link>
        </div>
      )}
      {expired.length > 0 && (
        <>
          <h2 className="ap-h">Access ended</h2>
          <div className="card divide-y divide-line overflow-hidden">
            {expired.map((b) => (
              <div key={b.id} className="p-3.5">
                <div className="mb-3 flex items-center gap-3">
                  <span className="ap-ic bg-paper text-muted"><Lock size={19} /></span>
                  <span className="ap-text"><b dir="auto">{b.course}</b><small>{b.title}{b.expires_at ? ` · Ended ${day(b.expires_at)}` : ''}</small></span>
                </div>
                <MoreTime batchId={Number(b.id)} ask={b.ask} />
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

type Initiative = { id: string; title: string; summary: string; image_key: string | null };

export function AppExplore({ soon, more, initiatives, posts, offers }: Extras) {
  const slide = (title: string, list: JoinBatch[], isSoon: boolean) =>
    list.length > 0 && (
      <>
        <h2 className="ap-h">{title}</h2>
        <div className="ap-slide">{list.map((b) => <JoinCard key={b.id} b={b} soon={isSoon} />)}</div>
      </>
    );
  return (
    <div className="stack">
      <Segments on="explore" />
      <CampaignCards list={offers} />
      {slide('Starting soon', soon, true)}
      {slide('Courses you can join', more, false)}
      {initiatives.length > 0 && (
        <>
          <h2 className="ap-h">Welfare initiatives</h2>
          <div className="card divide-y divide-line overflow-hidden">
            {initiatives.slice(0, 6).map((w) => (
              <Link key={w.id} href={`/dashboard/initiatives/${w.id}`} className="ap-row">
                {w.image_key ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <span className="ap-thumb"><img src={`/api/img/${w.image_key.replace(/^images\//, '')}`} alt="" loading="lazy" className="h-full w-full object-cover" /></span>
                ) : (
                  <span className="ap-ic bg-red-50 text-red-700"><HeartHandshake size={20} /></span>
                )}
                <span className="ap-text"><b dir="auto">{w.title}</b>{w.summary && <small dir="auto">{w.summary}</small>}</span>
                <ChevronRight size={18} />
              </Link>
            ))}
          </div>
        </>
      )}
      <h2 className="ap-h">More from Al Midrar</h2>
      <div className="card divide-y divide-line overflow-hidden">
        {posts.length > 0 && (
          <Link href="/blog" className="ap-row"><span className="ap-ic bg-blue-50 text-blue-700"><Newspaper size={20} /></span><span className="ap-text"><b>Articles</b><small dir="auto">{posts[0].title}</small></span><ChevronRight size={18} /></Link>
        )}
        <Link href="/counseling" className="ap-row"><span className="ap-ic bg-emerald-50 text-emerald-700"><MessageCircleHeart size={20} /></span><span className="ap-text"><b>Counseling</b><small>Private, online or in person</small></span><ChevronRight size={18} /></Link>
        <Link href="/welfare" className="ap-row"><span className="ap-ic bg-red-50 text-red-700"><HeartHandshake size={20} /></span><span className="ap-text"><b>All welfare work</b><small>What Al Midrar does for people</small></span><ChevronRight size={18} /></Link>
      </div>
    </div>
  );
}
