import Link from 'next/link';
import { ArrowRight, BadgeCheck, ChevronDown, PlayCircle, Quote, Star } from 'lucide-react';
import { query } from '@/lib/db';
import { INSTITUTE } from '@/lib/institute';
import { approvedReviews, shortName } from '@/lib/reviews';
import { latestPosts } from '@/lib/blog';
import { Slider } from '@/components/Slider';
import { BlogCards } from '@/components/BlogCards';
import { ReviewText, ReviewVideo, TestimonialSlider, VideoCard, VoiceVideo } from './HomeSections';

type Row = { id: string; kind: 'faq' | 'review' | 'video'; title: string; body: string; extra: string; rating: number; video: boolean; poster: boolean };

async function load() {
  const rows = await query<Row>(
    `SELECT id, kind, title, body, extra, rating, (video_key IS NOT NULL) AS video, (image_key IS NOT NULL) AS poster
       FROM home_content WHERE visible AND NOT archived ORDER BY sort, id`
  );
  return {
    faqs: rows.filter((r) => r.kind === 'faq'),
    reviews: await approvedReviews(12),
    // Voices the office added: written ones join the reviews, videos get their own row.
    voices: rows.filter((r) => r.kind === 'review' && !r.video).slice(0, 30),
    voiceVideos: rows.filter((r) => r.kind === 'review' && r.video).slice(0, 24),
    posts: await latestPosts(3),
    videos: rows.filter((r) => r.kind === 'video' && /^[A-Za-z0-9_-]{11}$/.test(r.extra)),
  };
}

/** A voice may start with a short heading line, then an empty line, then the words. */
function splitVoice(body: string) {
  const i = body.indexOf('\n\n');
  return i > 0 && i <= 80 ? { head: body.slice(0, i).trim(), text: body.slice(i + 2).trim() } : { head: '', text: body };
}

/** Videos, learner reviews and questions, as on almidrar.com. Each section hides itself while it is empty. */
export async function HomeExtras() {
  const { faqs, reviews, voices, voiceVideos, posts, videos } = await load();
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

      {reviews.length + voices.length + voiceVideos.length > 0 && (
        <section className="relative overflow-hidden bg-[linear-gradient(135deg,#f7a866_0%,#f08b3a_55%,#dc7426_100%)] pb-16 pt-24">
          <svg className="absolute inset-x-0 top-0 h-14 w-full text-paper" viewBox="0 0 1440 80" preserveAspectRatio="none" aria-hidden>
            <path fill="currentColor" d="M0 0h1440v34c-180 30-420 46-720 22S180 6 0 40z" />
          </svg>
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <p className="text-center text-xs font-bold uppercase tracking-[0.25em] text-white">Reviews</p>
            <h2 className="text-center text-3xl font-extrabold tracking-tight text-white sm:text-4xl">Voices of our learners</h2>
            {reviews.length + voices.length > 0 && <div className="mt-10">
              <TestimonialSlider>
                {[...reviews.map((r) => (
                  <li key={r.id} className="relative flex w-full shrink-0 snap-start flex-col rounded-2xl bg-night p-6 text-white shadow-xl shadow-black/15 sm:w-[calc(50%-10px)] lg:w-[calc(33.333%-14px)]">
                    <Quote size={34} className="absolute right-5 top-5 text-brand/40" aria-hidden />
                    <span className="flex items-center gap-4 pr-10">
                    <span className="flex gap-0.5" role="img" aria-label={`${r.rating} out of 5 stars`}>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star key={n} size={16} className={n <= r.rating ? 'fill-brand text-brand' : 'text-white/20'} aria-hidden />
                      ))}
                    </span>
                    {r.hasVideo && <ReviewVideo id={r.id} name={r.name} />}
                    </span>
                    <div className="mt-3 flex-1">
                      <ReviewText text={r.body} dark />
                    </div>
                    <div className="mt-5 flex items-center gap-3 border-t border-white/10 pt-4">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand font-bold text-white">{r.name[0]?.toUpperCase()}</span>
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5 truncate font-semibold">
                          {r.name} <BadgeCheck size={15} className="shrink-0 text-emerald-400" aria-label="Verified student" />
                        </span>
                        <span className="block truncate text-xs text-white/60">Student · {r.course}</span>
                      </span>
                    </div>
                  </li>
                )), ...voices.map((v) => {
                  const name = shortName(v.title);
                  const { head, text } = splitVoice(v.body);
                  return (
                    <li key={`v${v.id}`} className="relative flex w-full shrink-0 snap-start flex-col rounded-2xl bg-night p-6 text-white shadow-xl shadow-black/15 sm:w-[calc(50%-10px)] lg:w-[calc(33.333%-14px)]">
                      <Quote size={34} className="absolute right-5 top-5 text-brand/40" aria-hidden />
                      {v.rating > 0 && (
                        <span className="mb-3 flex gap-0.5" role="img" aria-label={`${v.rating} out of 5 stars`}>
                          {[1, 2, 3, 4, 5].map((n) => <Star key={n} size={16} className={n <= v.rating ? 'fill-brand text-brand' : 'text-white/20'} aria-hidden />)}
                        </span>
                      )}
                      {head && <p className="pr-10 font-bold tracking-tight">{head}</p>}
                      <div className="mt-2 flex-1"><ReviewText text={text} dark /></div>
                      <div className="mt-5 flex items-center gap-3 border-t border-white/10 pt-4">
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand font-bold text-white">{name[0]?.toUpperCase()}</span>
                        <span className="min-w-0">
                          <span className="block truncate font-semibold">{name}</span>
                          {v.extra && <span className="block truncate text-xs text-white/60">{v.extra}</span>}
                        </span>
                      </div>
                    </li>
                  );
                })]}
              </TestimonialSlider>
            </div>}
            {voiceVideos.length > 0 && (
              <div className="text-white [&_button]:text-ink">
                <Slider title="Hear it from our students" auto={3500}>
                  {voiceVideos.map((v) => <VoiceVideo key={v.id} id={Number(v.id)} course={v.extra} poster={v.poster} />)}
                </Slider>
              </div>
            )}
          </div>
        </section>
      )}

      {posts.length > 0 && (
        <section id="blogs" className="border-b border-line bg-surface">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="text-3xl font-extrabold tracking-tight">From our blog</h2>
                <p className="mt-1 text-muted">Islamic guidance, history and Arabic lessons to read at your own pace.</p>
              </div>
              <Link href="/blog" className="inline-flex min-h-11 items-center gap-1.5 font-bold text-brand-dark hover:underline">All blogs <ArrowRight size={16} /></Link>
            </div>
            <BlogCards posts={posts} />
          </div>
        </section>
      )}

      {faqs.length > 0 && (
        <section id="faqs" className="mx-auto max-w-4xl scroll-mt-24 px-4 py-16 sm:px-6">
          <p className="text-center text-xs font-bold uppercase tracking-[0.25em] text-brand">FAQs</p>
          <h2 className="text-center text-3xl font-extrabold tracking-tight">Frequently asked questions</h2>
          <div className="mt-8 space-y-3">
            {faqs.slice(0, 6).map((f, i) => (
              <details key={f.id} className="card group p-0 [&_summary::-webkit-details-marker]:hidden" open={i === 0}>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-semibold">
                  {f.title}
                  <ChevronDown size={18} className="shrink-0 text-brand transition-transform group-open:rotate-180" />
                </summary>
                <p className="whitespace-pre-line px-5 pb-5 text-sm leading-relaxed text-muted">{f.body}</p>
              </details>
            ))}
          </div>
          {faqs.length > 6 && (
            <p className="mt-6 text-center">
              <Link href="/faqs" className="inline-flex items-center gap-2 font-bold text-brand-dark hover:gap-3">
                See all {faqs.length} questions <ArrowRight size={16} />
              </Link>
            </p>
          )}
        </section>
      )}
    </>
  );
}

/** "Don't just learn, transform your life": the closing call to action. The picture stays still while the page scrolls past it. */
export async function HomeCta() {
  const banner = await query<{ id: string }>('SELECT id FROM home_banners WHERE visible AND NOT archived ORDER BY sort, id LIMIT 1');
  const bg = banner[0] ? `url(/api/banner/${banner[0].id})` : undefined;
  return (
    <section className="px-4 pb-16 sm:px-6">
      <div
        className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl border border-brand/60 bg-night bg-cover bg-center px-6 py-14 text-white shadow-2xl shadow-black/20 sm:px-12 md:bg-fixed"
        style={bg ? { backgroundImage: bg } : undefined}
      >
        <span className="pointer-events-none absolute inset-0 bg-[linear-gradient(100deg,rgba(20,14,10,0.92)_0%,rgba(60,32,14,0.78)_55%,rgba(220,116,38,0.55)_100%)]" aria-hidden />
        <div className="relative flex flex-col items-start justify-between gap-8 md:flex-row md:items-center">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
              <span className="text-brand">Don&rsquo;t just learn.</span> Transform your life.
            </h2>
            <p className="mt-3 text-white/85">
              Every step you take in seeking knowledge brings you closer to Allah. Begin your journey with {INSTITUTE.name} today.
            </p>
          </div>
          <Link href="/signup" className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-brand px-7 py-3.5 font-bold text-white shadow-lg shadow-black/20 transition hover:gap-3 hover:bg-brand-dark">
            Start now <ArrowRight size={17} />
          </Link>
        </div>
      </div>
    </section>
  );
}
