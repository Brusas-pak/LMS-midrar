import { Suspense } from 'react';
import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { Skeleton } from '@/components/Skeleton';
import { requireUser } from '@/lib/auth';
import { letterSettings } from '@/lib/lorLetters';
import { LetterDesigner } from './LetterDesigner';
import { CourseLetters, Signers } from './SignersCourses';

export const metadata = { title: 'Letter designs' };

const TABS = [['exam', 'Exam letter'], ['faculty', 'Faculty letter'], ['signers', 'Signers'], ['courses', 'Courses']] as const;
const ABOUT = {
  exam: 'For courses with exams: Al Midrar’s own design, signed by the CEO, with attendance, marks and grade.',
  faculty: 'For courses without exams: the course teacher’s name and signature.',
  signers: 'The people who sign. A new signature is used from the next letter; letters already made stay as they are.',
  courses: 'Which letter each course gives, and who signs it. Every change is saved at once.',
};

async function Content({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await requireUser('admin');
  const raw = String((await searchParams).tab ?? 'exam');
  const tab = TABS.find(([k]) => k === raw)?.[0] ?? 'exam';
  const s = await letterSettings();
  return (
    <div className="space-y-4">
      <Link href="/admin/lor" className="site-only inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark"><ChevronLeft size={16} /> Letters of Recommendation</Link>
      <h1 className="site-only text-xl font-bold tracking-tight">Letter designs</h1>
      <nav className="ap-chips" aria-label="Letter settings">
        {TABS.map(([k, label]) => <Link key={k} href={`/admin/lor/letters?tab=${k}`} replace scroll={false} aria-current={k === tab ? 'page' : undefined}>{label}</Link>)}
      </nav>
      <p className="text-sm text-muted">{ABOUT[tab]}</p>
      {tab === 'signers' ? <Signers signers={s.signers} />
        : tab === 'courses' ? <CourseLetters courses={s.courses} signers={s.signers} />
        : <LetterDesigner key={tab} kind={tab} saved={s.designs[tab]} signer={s.signers.find((x) => (tab === 'exam' ? x.ceo : !x.ceo && x.active && x.signatureKey))} />}
    </div>
  );
}

export default function LetterSettingsPage(props: { searchParams: Promise<{ tab?: string }> }) {
  return <Suspense fallback={<Skeleton shape="editor" />}><Content {...props} /></Suspense>;
}
