import Link from 'next/link';
import { ArrowRight, BadgeCheck, ChevronDown, PlayCircle, Quote, Star } from 'lucide-react';
import { query } from '@/lib/db';
import { INSTITUTE } from '@/lib/institute';
import { approvedReviews } from '@/lib/reviews';
import { ReviewText, ReviewVideo, VideoCard } from './HomeSections';

type Row = { id: string; kind: 'faq' | 'review' | 'video'; title: string; body: string; extra: string; rating: number };

async function load() {
  const rows = await query<Row>(
    `SELECT id, kind, title, body, extra, rating FROM home_content WHERE visible AND NOT archived AND kind <> 'review' ORDER BY sort, id`
  );
  return {
    faqs: rows.filter((r) => r.kind === 'faq'),
    reviews: await approvedReviews(12),
    videos: rows.filter((r) => r.kind === 'video' && /^[A-Za-z0-9_-]{11}$/.test(r.extra)),
  };
}

/** Videos, learner reviews and questions, as on almidrar.com. Each section hides itself while it is empty. */
export async function HomeExtras() {
  const { faqs, reviews, videos } = await load();
  return (
    <>
      {videos.length > 0 && (
        <section className="bg-night text-white">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-2xl">
                <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand">Explore</p>
                <h2 className="text-3xl font-extrabold tracking-tight">Watch our videos</h2>
                <p className="mt-2 text-white/70">Talks, reminders and podcasts from our scholars, for learners of every level.</p>
              </div>
              <a href={INSTITUTE.social.find(([n]) => n === 'YouTube')?.[1]} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-full border border-white/25 px-5 py-2.5 text-sm font-bold hover:border-brand hover:text-brand">
                <PlayCircle size={17} /> More on YouTube
              </a>
            </div>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {videos.slice(0, 8).map((v) => (
                <VideoCard key={v.id} id={v.extra} title={v.title} />
              ))}
            </div>
          </div>
        </section>
      )}

      {reviews.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <p className="text-center text-xs font-bold uppercase tracking-[0.25em] text-brand">Reviews</p>
          <h2 className="text-center text-3xl font-extrabold tracking-tight">Voices of our learners</h2>
          <ul className="mt-10 flex snap-x snap-mandatory gap-5 overflow-x-auto pb-4 [scrollbar-width:thin]">
            {reviews.map((r) => (
              <li key={r.id} className="card relative flex w-[85%] shrink-0 snap-start flex-col p-6 sm:w-[46%] lg:w-[31.5%]">
                <Quote size={34} className="absolute right-5 top-5 text-brand/15" aria-hidden />
                {r.hasVideo && <ReviewVideo id={r.id} name={r.name} />}
                <span className="flex gap-0.5" aria-label={`${r.rating} out of 5 stars`}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star key={n} size={16} className={n <= r.rating ? 'fill-brand text-brand' : 'text-line'} aria-hidden />
                  ))}
                </span>
                <div className="mt-3 flex-1">
                  <ReviewText text={r.body} />
                </div>
                <div className="mt-5 flex items-center gap-3 border-t border-line pt-4">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand/10 font-bold text-brand-dark">{r.name[0]?.toUpperCase()}</span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 truncate font-semibold">
                      {r.name} <BadgeCheck size={15} className="shrink-0 text-emerald-600" aria-label="Verified student" />
                    </span>
                    <span className="block truncate text-xs text-muted">Student · {r.course}</span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {faqs.length > 0 && (
        <section id="faqs" className="mx-auto max-w-4xl scroll-mt-24 px-4 py-16 sm:px-6">
          <p className="text-center text-xs font-bold uppercase tracking-[0.25em] text-brand">FAQs</p>
          <h2 className="text-center text-3xl font-extrabold tracking-tight">Frequently asked questions</h2>
          <div className="mt-8 space-y-3">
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
        </section>
      )}
    </>
  );
}

/** "Don't just learn, transform your life": the closing call to action. */
export function HomeCta() {
  return (
    <section className="px-4 pb-16 sm:px-6">
      <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-[linear-gradient(135deg,#f7a866_0%,#f08b3a_55%,#dc7426_100%)] px-6 py-12 text-center text-white sm:px-12">
        <span className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10" aria-hidden />
        <span className="pointer-events-none absolute -bottom-20 -left-10 h-64 w-64 rounded-full bg-white/10" aria-hidden />
        <h2 className="relative text-3xl font-extrabold tracking-tight sm:text-4xl">Don&rsquo;t just learn. Transform your life.</h2>
        <p className="relative mx-auto mt-3 max-w-2xl text-white/90">
          Every step you take in seeking knowledge brings you closer to Allah. Begin your journey with {INSTITUTE.name} today.
        </p>
        <Link href="/signup" className="relative mt-7 inline-flex items-center gap-2 rounded-full bg-white px-7 py-3 font-bold text-brand-dark shadow-lg shadow-black/10 transition hover:gap-3">
          Start now <ArrowRight size={17} />
        </Link>
      </div>
    </section>
  );
}
