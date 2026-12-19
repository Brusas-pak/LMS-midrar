import { Suspense } from 'react';
import { ChevronDown, MessageCircle } from 'lucide-react';
import { PublicFooter, PublicHeader } from '../PublicFrame';
import { query } from '@/lib/db';
import { INSTITUTE } from '@/lib/institute';

export const metadata = { title: 'Frequently asked questions', description: 'Quick answers about Al Midrar courses, online learning, counseling and welfare.' };

/** Every visible question from Website > Questions, in the office's order. */
async function Questions() {
  const faqs = await query<{ id: string; title: string; body: string }>(
    `SELECT id, title, body FROM home_content WHERE kind = 'faq' AND visible AND NOT archived ORDER BY sort, id`
  );
  if (!faqs.length) return <p className="text-center text-muted">Questions will appear here soon.</p>;
  return (
    <div className="space-y-3">
      {faqs.map((f, i) => (
        <details key={f.id} className="card group p-0 [&_summary::-webkit-details-marker]:hidden" open={i === 0}>
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-semibold">
            {f.title}
            <ChevronDown size={18} className="shrink-0 text-brand transition-transform group-open:rotate-180" />
          </summary>
          <p className="whitespace-pre-line px-5 pb-5 text-sm leading-relaxed text-muted">{f.body}</p>
        </details>
      ))}
    </div>
  );
}

export default function FaqsPage() {
  return (
    <div className="min-h-screen overflow-x-clip">
      <PublicHeader />
      <main>
        <section className="bg-night text-white">
          <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
            <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand">FAQs</p>
            <h1 className="mt-2 text-4xl font-extrabold tracking-tight">Have questions about Al Midrar?</h1>
            <p className="mt-3 max-w-2xl text-white/70">
              Quick answers about our courses, online learning, counseling and welfare initiatives.
            </p>
          </div>
        </section>
        <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
          <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-paper" />}>
            <Questions />
          </Suspense>
          <div className="card mt-10 flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-bold tracking-tight">Didn&rsquo;t find your answer?</p>
              <p className="text-sm text-muted">Write to {INSTITUTE.email} or message us on WhatsApp, and our team will reply shortly.</p>
            </div>
            <a href={`mailto:${INSTITUTE.email}`} className="btn-primary shrink-0"><MessageCircle size={16} /> Email us</a>
          </div>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
