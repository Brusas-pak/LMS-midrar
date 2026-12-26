import { CalendarPlus, CalendarX2, Clock3, Megaphone, VideoOff } from 'lucide-react';
import type { NoticeKind } from '@/lib/noticeText';
import { KIND_LABEL } from '@/lib/noticeText';

export type NoticeItem = { id: number; body: string; course: string; kind: NoticeKind; subject: string; time: string };

const LOOK: Record<NoticeKind, { icon: typeof Clock3; tone: string }> = {
  new: { icon: CalendarPlus, tone: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200' },
  moved: { icon: Clock3, tone: 'bg-sky-500/15 text-sky-800 dark:text-sky-200' },
  postponed: { icon: Clock3, tone: 'bg-amber-400/20 text-amber-900 dark:text-amber-800' },
  cancelled: { icon: CalendarX2, tone: 'bg-red-500/15 text-red-700 dark:text-red-700' },
  not_live: { icon: VideoOff, tone: 'bg-violet-500/15 text-violet-800 dark:text-violet-200' },
  note: { icon: Megaphone, tone: 'bg-amber-400/20 text-amber-900 dark:text-amber-800' },
};

/** One short reminder: a coloured kind pill, the time pill, the line itself and the course under it. */
export function NoticeCard({ n, glass }: { n: NoticeItem; glass?: boolean }) {
  const look = LOOK[n.kind] ?? LOOK.note;
  const Icon = look.icon;
  return (
    <div
      className={`flex gap-3 rounded-2xl p-3.5 text-sm ${
        glass ? 'bg-white/90 shadow-sm dark:bg-white/5' : 'border border-line bg-white/80 shadow-sm backdrop-blur dark:bg-slate-900/60'
      }`}
    >
      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${look.tone}`}>
        <Icon size={17} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${look.tone}`}>{KIND_LABEL[n.kind] ?? 'Notice'}</span>
          {n.time && <span className="rounded-full bg-slate-900/5 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums dark:bg-white/10">{n.time}</span>}
        </div>
        <p className="mt-1.5 font-medium leading-snug">{n.body}</p>
        <p className="mt-0.5 truncate text-xs text-muted">{n.course}</p>
      </div>
    </div>
  );
}
