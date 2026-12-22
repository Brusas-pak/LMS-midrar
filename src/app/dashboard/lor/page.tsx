import { Suspense } from 'react';
import Link from 'next/link';
import { ChevronLeft, ExternalLink, FileSignature } from 'lucide-react';
import { StudentShell } from '@/components/StudentShell';
import { requireUser } from '@/lib/auth';

export const metadata = { title: 'Letter of Recommendation' };

/** For now the LoR is applied for on its own portal; this page explains the steps and links there. */
const LOR_PORTAL = 'https://lor-midrar.vercel.app';

const STEPS = [
  { title: 'Send the request', text: 'Fill in the LoR form with your name as it should appear on the letter, your course and why you need it.' },
  { title: 'We check your record', text: 'The faculty reviews your attendance, exams and work. This usually takes 3 to 5 days.' },
  { title: 'Short viva', text: 'You get a time and a meeting link for a short viva voce with a teacher.' },
  { title: 'Get your letter', text: 'Once approved, download the signed letter, or ask for a printed copy by post.' },
];

async function Content() {
  await requireUser('student');
  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/dashboard" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> My courses
      </Link>
      <div className="card p-6">
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-brand/10 text-brand">
          <FileSignature size={22} />
        </span>
        <h1 className="mt-3 text-xl font-bold tracking-tight">Letter of Recommendation</h1>
        <p className="mt-1 text-sm text-muted">
          Finished a course and need a letter for admission, a scholarship or a job? Follow these steps.
        </p>
        <ol className="mt-5 space-y-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex gap-3">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand text-xs font-bold text-white">{i + 1}</span>
              <span>
                <span className="block text-sm font-semibold">{s.title}</span>
                <span className="block text-sm text-muted">{s.text}</span>
              </span>
            </li>
          ))}
        </ol>
        <div className="mt-6 flex flex-wrap gap-2">
          <a href={LOR_PORTAL} target="_blank" rel="noopener noreferrer" className="btn-primary">
            Apply for an LoR <ExternalLink size={15} />
          </a>
          <a href={`${LOR_PORTAL}/track`} target="_blank" rel="noopener noreferrer" className="btn-ghost">
            Track my request
          </a>
        </div>
        <p className="mt-3 text-xs text-muted">The form opens on the Al Midrar LoR portal in a new tab.</p>
      </div>
    </div>
  );
}

export default function LorPage() {
  return (
    <StudentShell>
      <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
        <Content />
      </Suspense>
    </StudentShell>
  );
}
