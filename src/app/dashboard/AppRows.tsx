import Link from 'next/link';
import { ClassHere } from '@/components/ClassHere';
import { LiveWatch } from '@/components/LiveWatch';
import { Award, CalendarClock, CalendarPlus, CalendarX2, ChevronRight, ClipboardCheck, Clock3, FileSignature, Layers, LifeBuoy, Megaphone, ReceiptText, Sparkles, Video, VideoOff } from 'lucide-react';
import type { Cat, Ev, Note } from '@/lib/reminders';
import { KIND_LABEL, type NoticeKind } from '@/lib/noticeText';
import type { NoticeItem } from '@/components/NoticeCard';

/** One line per reminder in the phone app: a coloured sign, what it is, and where a tap goes. */

export const clock = (iso: string) => new Date(iso).toLocaleString('en-US', { timeZone: 'Asia/Karachi', hour: 'numeric', minute: '2-digit', hour12: true });

const NOTE: Record<Exclude<Cat, 'class'>, { icon: typeof Video; tone: string }> = {
  change: { icon: Clock3, tone: 'bg-blue-50 text-blue-700' },
  exam: { icon: ClipboardCheck, tone: 'bg-blue-50 text-blue-700' },
  new: { icon: Sparkles, tone: 'bg-violet-50 text-violet-700' },
  study: { icon: Layers, tone: 'bg-violet-50 text-violet-700' },
  result: { icon: Award, tone: 'bg-emerald-50 text-emerald-700' },
  letter: { icon: FileSignature, tone: 'ap-soft' },
  access: { icon: CalendarClock, tone: 'bg-amber-50 text-amber-800' },
  fees: { icon: ReceiptText, tone: 'bg-amber-50 text-amber-800' },
  help: { icon: LifeBuoy, tone: 'bg-emerald-50 text-emerald-700' },
};
const NOTICE: Record<NoticeKind, { icon: typeof Video; tone: string }> = {
  new: { icon: CalendarPlus, tone: 'bg-emerald-50 text-emerald-700' },
  moved: { icon: Clock3, tone: 'bg-blue-50 text-blue-700' },
  postponed: { icon: Clock3, tone: 'bg-amber-50 text-amber-800' },
  cancelled: { icon: CalendarX2, tone: 'bg-red-50 text-red-700' },
  not_live: { icon: VideoOff, tone: 'bg-violet-50 text-violet-700' },
  note: { icon: Megaphone, tone: 'bg-amber-50 text-amber-800' },
};

export function ClassRow({ c }: { c: Ev }) {
  const now = c.status === 'live' || c.status === 'waiting';
  const ended = c.status === 'ended';
  return (
    <ClassHere id={c.id} title={c.title} className="ap-row">
    <LiveWatch id={c.id} status={c.status} />
    <Link href={ended ? `/learn/${c.batch_id}?tab=recordings` : `/learn/${c.batch_id}/live/${c.id}`} className="ap-row">
      <span className={`ap-ic ${c.status === 'live' ? 'bg-red-50 text-red-700' : ended ? 'bg-paper text-muted' : 'ap-soft'}`}><Video size={20} /></span>
      <span className="ap-text">
        <b dir="auto">{c.title}</b>
        <small>{c.status === 'live' ? 'Live now' : ended ? `Ended · ${clock(c.start_at)}` : c.status === 'waiting' ? `Starting soon · ${clock(c.start_at)}` : `${clock(c.start_at)} · Join opens ${clock(c.opens_at)}`}</small>
      </span>
      {now ? <span className="ap-pill bg-red-600 text-white dark:text-night">Join</span> : <ChevronRight size={18} />}
    </Link>
    </ClassHere>
  );
}

export function NoteRow({ n }: { n: Note & { unread?: boolean } }) {
  const look = NOTE[n.cat as Exclude<Cat, 'class'>] ?? NOTE.new;
  return (
    <Link href={n.href} className="ap-row">
      <span className={`ap-ic ${look.tone}`}><look.icon size={20} /></span>
      <span className="ap-text"><b className="!whitespace-normal">{n.title}{n.unread && <i className="new-dot" role="img" aria-label="New" />}</b><small dir="auto">{n.text}</small></span>
      <ChevronRight size={18} />
    </Link>
  );
}

export function NoticeRow({ n }: { n: NoticeItem }) {
  const look = NOTICE[n.kind] ?? NOTICE.note;
  return (
    <div className="ap-row">
      <span className={`ap-ic ${look.tone}`}><look.icon size={20} /></span>
      <span className="ap-text">
        <b className="!whitespace-normal" dir="auto">{n.body}</b>
        <small>{KIND_LABEL[n.kind] ?? 'Notice'} · {n.course}</small>
      </span>
    </div>
  );
}
