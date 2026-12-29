import Link from 'next/link';
import { ClassHere } from '@/components/ClassHere';
import { LiveWatch } from '@/components/LiveWatch';
import { Award, CalendarClock, Check, ChevronRight, ClipboardCheck, GraduationCap, PlayCircle, Search, Video } from 'lucide-react';
import type { CurrentUser } from '@/lib/auth';
import { examsToMark, staffClasses, waitingForStaff, type StaffClass } from '@/lib/staffHome';
import { StartsIn } from '@/components/StartsIn';
import { UserAvatar } from '@/components/UserAvatar';
import { WaitingCount } from '@/components/waiting';
import { WAIT, WAIT_ORDER } from './waitingLook';

/*
 * The phone app's first tab for staff (inside .app-only): Today for a teacher, Overview for an admin.
 * It reads the same rows as the website's overview. The page has checked the role already.
 */

const pk = (d: string | number, o: Intl.DateTimeFormatOptions) => new Date(d).toLocaleString('en-US', { timeZone: 'Asia/Karachi', ...o });
const clock = (d: string) => pk(d, { hour: 'numeric', minute: '2-digit', hour12: true });
const dayKey = (d: string | number) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
const nowMs = () => Date.now();
const endOf = (c: StaffClass) => new Date(c.startAt).getTime() + c.minutes * 60_000;
const roomOf = (c: StaffClass) => `/admin/batches/${c.batchId}/live/${c.id}`;
const people = (n: number) => `${n} ${n === 1 ? 'student' : 'students'}`;

function dayName(at: string, now: number) {
  const k = dayKey(at);
  if (k === dayKey(now)) return 'Today';
  if (k === dayKey(now + 86_400_000)) return 'Tomorrow';
  return pk(at, { weekday: 'long' });
}

/** The class that matters now: one that is on, else the first that is not over. */
function Hero({ c, now, isAdmin }: { c: StaffClass; now: number; isAdmin: boolean }) {
  const live = c.status === 'live';
  const soon = c.status === 'waiting';
  const today = dayKey(c.startAt) === dayKey(now);
  return (
    <section className="ap-hero rise" aria-label="Next class">
      <div className="flex items-center justify-between gap-2">
        <span className={`ap-pill ${live ? 'bg-[#c02626] text-white' : 'bg-brand text-night'}`}>
          {live ? <><span className="live-dot bg-white" /> Live now</> : soon ? 'Time to start' : 'Next class'}
        </span>
        {!live && !soon && today && <StartsIn at={c.startAt} className="!px-0 !text-[13px] text-[#cfcac3]" />}
      </div>
      <h2 dir="auto">{c.title}</h2>
      <p>{c.course} · {c.batch}<br />{dayName(c.startAt, now)}, {clock(c.startAt)} · {live ? `${c.joined} of ${c.enrolled} joined` : people(c.enrolled)}</p>
      <div className="mt-4 grid gap-2.5">
        {/* An admin's day is the whole schedule; the start button comes when there is something to start. */}
        <LiveWatch id={c.id} status={c.status} />
        {(!isAdmin || live || soon) && (
          <ClassHere id={c.id}>
            <Link href={roomOf(c)} className="btn-primary min-h-12 w-full justify-center text-[15px]"><Video size={19} /> {live ? 'Join as host' : 'Start class'}</Link>
          </ClassHere>
        )}
        {isAdmin && <Link href="/admin/schedule" className="ap-hero-btn w-full justify-center gap-2"><CalendarClock size={18} /> Open schedule</Link>}
      </div>
    </section>
  );
}

function ClassLine({ c, now }: { c: StaffClass; now: number }) {
  const live = c.status === 'live';
  const over = !live && (c.status === 'ended' || endOf(c) <= now);
  return (
    <ClassHere id={c.id} title={c.title} className="ap-row">
    <LiveWatch id={c.id} status={c.status} />
    <Link href={over ? `/admin/batches/${c.batchId}` : roomOf(c)} className="ap-row">
      <span className={`ap-ic ${live ? 'bg-red-50 text-red-700' : over ? 'bg-paper text-muted' : 'ap-soft'}`}><Video size={20} /></span>
      <span className="ap-text">
        <b dir="auto">{c.title}</b>
        <small>{over ? `Ended · ${clock(c.startAt)}` : `${dayName(c.startAt, now)}, ${clock(c.startAt)} · ${c.batch}`}</small>
      </span>
      {live ? <span className="ap-pill bg-red-600 text-white dark:text-night">Live now</span> : <ChevronRight size={18} />}
    </Link>
    </ClassHere>
  );
}

/** Asks Zoom which classes are on, so it loads by itself; its place is kept while it does. */
export async function AppClasses({ user }: { user: CurrentUser }) {
  const isAdmin = user.role === 'admin';
  const all = await staffClasses(isAdmin ? null : user.id);
  const now = nowMs();
  const open = all.filter((c) => c.status === 'live' || (c.status !== 'ended' && endOf(c) > now));
  const hero = open.find((c) => c.status === 'live') ?? open[0];
  const rest = all.filter((c) => c !== hero);
  const today = rest.filter((c) => dayKey(c.startAt) === dayKey(now));
  const later = rest.filter((c) => dayKey(c.startAt) > dayKey(now)).slice(0, isAdmin ? 3 : 6);
  const shown = isAdmin ? today.slice(0, 4) : today;
  return (
    <>
      {hero ? <Hero c={hero} now={now} isAdmin={isAdmin} /> : (
        <section className="ap-hero rise">
          <h2 className="!mt-0">No class this week</h2>
          <p>{isAdmin ? 'Paste the day’s schedule and the classes are made.' : 'Your next class shows here with its start button. The office adds it.'}</p>
          {isAdmin && <Link href="/admin/schedule" className="btn-primary mt-4 min-h-12 w-full justify-center text-[15px]"><CalendarClock size={19} /> Open schedule</Link>}
        </section>
      )}
      {shown.length > 0 && (
        <>
          <h2 className="ap-h">Today {isAdmin && today.length > shown.length && <Link href="/admin/schedule">All {today.length + (hero && dayKey(hero.startAt) === dayKey(now) ? 1 : 0)}</Link>}</h2>
          <div className="card divide-y divide-line overflow-hidden">{shown.map((c) => <ClassLine key={c.id} c={c} now={now} />)}</div>
        </>
      )}
      {later.length > 0 && !(isAdmin && shown.length > 0) && (
        <>
          <h2 className="ap-h">Next days</h2>
          <div className="card divide-y divide-line overflow-hidden">{later.map((c) => <ClassLine key={c.id} c={c} now={now} />)}</div>
        </>
      )}
    </>
  );
}

export const AppClassesWait = () => <div className="ap-hero grid min-h-52 place-items-center" role="status"><p>Checking the classes…</p></div>;

/** Exams with written answers to mark, one line each. */
export async function ToMark({ mine, always = false }: { mine: number | null; always?: boolean }) {
  const rows = await examsToMark(mine);
  if (!rows.length && !always) return null;
  return (
    <>
      <h2 className="ap-h">To mark</h2>
      {rows.length === 0 ? <p className="card flex items-center gap-3 p-4 text-sm text-muted"><Check size={18} className="shrink-0 text-emerald-700" /> Every paper is marked.</p> : (
        <div className="card divide-y divide-line overflow-hidden">
          {rows.map((r) => (
            <Link key={r.id} href={`/admin/exams/${r.id}/marking`} className="ap-row">
              <span className="ap-ic bg-blue-50 text-blue-700"><ClipboardCheck size={20} /></span>
              <span className="ap-text"><b dir="auto">{r.title}</b><small>{r.n} {Number(r.n) === 1 ? 'paper' : 'papers'} · {r.batch}</small></span>
              <span className="ap-pill ap-soft">Mark</span>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

export async function AppWaiting() {
  const rows = await waitingForStaff();
  const kinds = WAIT_ORDER.map((k) => ({ k, n: rows.filter((r) => r.kind === k).length })).filter((x) => x.n);
  return (
    <>
      <WaitingCount n={rows.length} />
      <h2 className="ap-h">Waiting for you {rows.length > 0 && <Link href="/admin/waiting">See all</Link>}</h2>
      {rows.length === 0 ? <p className="card flex items-center gap-3 p-4 text-sm text-muted"><Check size={18} className="shrink-0 text-emerald-700" /> Nothing waiting. Students’ requests show here.</p> : (
        <div className="card divide-y divide-line overflow-hidden">
          {kinds.map(({ k, n }) => {
            const K = WAIT[k];
            return (
              <Link key={k} href={`/admin/waiting?kind=${k}`} className="ap-row">
                <span className={`ap-ic ${K.tone}`}><K.icon size={20} /></span>
                <span className="ap-text"><b>{K.many(n)}</b><small>{K.text}</small></span>
                <ChevronRight size={18} />
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}

export function AppHead({ user, title, sub }: { user: CurrentUser; title: string; sub: string }) {
  return (
    <header className="mb-3.5 flex items-center gap-2.5 pt-1">
      <div className="min-w-0 flex-1">
        <h1 className="text-[1.625rem] font-bold leading-tight tracking-tight">{title}</h1>
        <p className="text-[13px] text-muted">{sub}</p>
      </div>
      {user.role === 'admin' && <Link href="/admin/more?find=1" aria-label="Find a student, batch or page" className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line bg-surface"><Search size={20} /></Link>}
      <Link href="/admin/profile" aria-label="My profile" className="shrink-0 rounded-full"><UserAvatar id={user.id} name={user.name} photo={user.photo} className="h-11 w-11 text-sm" /></Link>
    </header>
  );
}

export function AppNumbers({ students, live, watched, certs, isAdmin }: { students: number; live: number | null; watched: number; certs: number; isAdmin: boolean }) {
  const cells = [
    { icon: GraduationCap, tone: 'ap-soft', n: students.toLocaleString('en-US'), t: isAdmin ? 'Active students now' : 'Your students now', href: isAdmin ? '/admin/users?role=student' : '/admin/courses' },
    { icon: Video, tone: 'bg-blue-50 text-blue-700', n: live === null ? '–' : `${live}%`, t: 'Live attendance', href: '/admin/results' },
    { icon: PlayCircle, tone: 'bg-violet-50 text-violet-700', n: watched.toLocaleString('en-US'), t: 'Recordings watched', href: '/admin/courses' },
    { icon: Award, tone: 'bg-emerald-50 text-emerald-700', n: certs.toLocaleString('en-US'), t: 'Certificates issued', href: isAdmin ? '/admin/certificates' : '/admin/results' },
  ];
  return (
    <>
      <h2 className="ap-h">Last 30 days</h2>
      <div className="grid grid-cols-2 gap-3">
        {cells.map((c) => (
          <Link key={c.t} href={c.href} className="card block p-4">
            <span className={`ap-ic ${c.tone}`}><c.icon size={20} /></span>
            <b className="mt-3 block text-[1.625rem] font-bold leading-none tracking-tight tabular-nums">{c.n}</b>
            <span className="mt-1.5 block text-[13px] text-muted">{c.t}</span>
          </Link>
        ))}
      </div>
    </>
  );
}
