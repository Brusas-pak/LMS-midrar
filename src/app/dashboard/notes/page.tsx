import { Suspense } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, NotebookPen } from 'lucide-react';
import { Skeleton } from '@/components/Skeleton';
import { StudentShell } from '@/components/StudentShell';
import { requireUser } from '@/lib/auth';
import { myNotes } from '@/lib/classNotes';

export const metadata = { title: 'My notes' };

const day = (d: Date | string) => new Date(d).toLocaleDateString('en-GB', { timeZone: 'Asia/Karachi', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

async function List({ searchParams }: PageProps<'/dashboard/notes'>) {
  const user = await requireUser('student');
  const batch = Number((await searchParams).batch);
  const one = Number.isSafeInteger(batch) && batch > 0;
  const notes = await myNotes(user.id, one ? batch : undefined);
  if (!notes.length)
    return (
      <div className="card flex flex-col items-center gap-3 px-6 py-14 text-center">
        <span className="grid h-14 w-14 place-items-center rounded-full bg-brand-soft text-brand-dark"><NotebookPen size={26} /></span>
        <h2 className="text-lg font-bold tracking-tight">No notes yet</h2>
        <p className="max-w-sm text-sm text-muted">In a live class, make the class small and press Notes. What you write shows here.</p>
        {one && <Link href="/dashboard/notes" className="btn-ghost min-h-11 border border-line">Notes of all courses</Link>}
      </div>
    );
  return (
    <>
      {one && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm">
          <b dir="auto">{notes[0].course}</b>
          <Link href="/dashboard/notes" className="inline-flex min-h-11 items-center font-semibold text-brand-dark hover:underline">Notes of all courses</Link>
        </div>
      )}
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {notes.map((n) => (
          <li key={n.id}>
            <Link href={`/dashboard/notes/${n.id}`} className="card flex h-full flex-col p-4 transition hover:border-brand">
              <span className="flex items-start gap-2">
                <b className="min-w-0 flex-1 text-[15px] leading-snug tracking-tight" dir="auto">{n.title}</b>
                <ChevronRight size={18} className="shrink-0 text-muted" />
              </span>
              <span className="mt-0.5 text-xs text-muted" dir="auto">{day(n.at)} · {n.course}</span>
              <span className="mt-3 line-clamp-3 whitespace-pre-line text-sm text-ink/80 [unicode-bidi:plaintext]">{n.body}</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

/** What this student wrote in live classes; only they can open it. */
export default function NotesPage(props: PageProps<'/dashboard/notes'>) {
  return (
    <StudentShell>
      <Link href="/dashboard" className="site-only mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark"><ChevronLeft size={16} /> My courses</Link>
      <h1 className="site-only text-2xl font-bold tracking-tight">My notes</h1>
      <p className="mb-5 mt-1 text-sm text-muted">What you wrote in live classes. Only you can see it.</p>
      <Suspense fallback={<Skeleton shape="stack" />}>
        <List {...props} />
      </Suspense>
    </StudentShell>
  );
}
