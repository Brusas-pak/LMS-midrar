import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight, Check, ChevronDown, ChevronLeft, MessageCircle } from 'lucide-react';
import { getCurrentUser } from '@/lib/auth';
import { cleanCampaign } from '@/lib/campaign';
import { CAMPAIGN_ON } from '@/lib/campaigns';
import { queryOne } from '@/lib/db';
import { INSTITUTE } from '@/lib/institute';
import { Countdown } from '../../HomeSections';
import { PublicFooter, PublicHeader } from '../../PublicFrame';
import { Reserve } from './Reserve';

export const metadata = { title: 'Al Midrar offer' };

/** Public page of one campaign (Website settings, Campaigns). An admin can open it before it is switched on. */
async function Content({ params }: PageProps<'/offers/[id]'>) {
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const user = await getCurrentUser();
  const c = await queryOne<{ title: string; image_key: string | null; data: unknown; on: boolean }>(
    `SELECT title, image_key, data, (${CAMPAIGN_ON}) AS on FROM campaigns WHERE id = $1 AND NOT archived`,
    [id]
  );
  if (!c || (!c.on && user?.role !== 'admin')) notFound();
  const d = cleanCampaign(c.data);
  const whatsapp = d.whatsapp || INSTITUTE.whatsapp;
  const name = [c.title, d.accent].filter(Boolean).join(' ').replace(/[.\s]+$/, '');
  const ask = `https://wa.me/${whatsapp}?text=${encodeURIComponent(`Assalam u alaikum, I want to know more about ${name}.`)}`;
  const day = d.date ? new Date(`${d.date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '';

  return (
    <>
      <section className="relative isolate overflow-hidden bg-[#171310] text-white">
        {c.image_key && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/offers/${id}`} alt="" className="absolute inset-0 -z-20 h-full w-full object-cover object-[70%_center]" />
            <div className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(23,19,16,.82),rgba(23,19,16,.92))] md:bg-[linear-gradient(90deg,#171310_18%,rgba(23,19,16,.86)_50%,rgba(23,19,16,.28))]" />
          </>
        )}
        <div className="mx-auto max-w-7xl px-4 pb-14 pt-6 sm:px-6 md:pb-20">
          <p className="mb-8 flex flex-wrap items-center gap-3 text-sm text-white/75 md:mb-14">
            <Link href={user?.role === 'student' ? '/dashboard' : '/'} className="public-chrome inline-flex min-h-11 items-center gap-1 hover:text-white"><ChevronLeft size={16} /> Home</Link>
            {!c.on && <span className="rounded-full bg-amber-300 px-3 py-1 text-xs font-bold text-[#1d1b19]">Only admins see this page now</span>}
          </p>
          <div className="rise max-w-2xl">
            {d.kicker && <p className="text-sm font-bold text-brand">{d.kicker}</p>}
            {d.arabic && <p lang="ar" dir="rtl" className="mt-3 w-fit font-[family-name:var(--font-urdu)] text-3xl leading-relaxed text-white/90 sm:text-4xl">{d.arabic}</p>}
            <h1 className="mt-2 text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-6xl">
              {c.title} {d.accent && <span className="block text-brand">{d.accent}</span>}
            </h1>
            {d.summary && <p className="mt-5 max-w-xl whitespace-pre-line text-base leading-relaxed text-white/80 sm:text-lg">{d.summary}</p>}
          </div>
          {d.facts.length > 0 && (
            <dl className="mt-8 grid max-w-3xl grid-cols-2 gap-x-6 gap-y-5 border-y border-white/15 py-5 md:grid-cols-4">
              {d.facts.map((f) => (
                <div key={f.label}><dt className="text-xs text-white/65">{f.label}</dt><dd className="mt-0.5 font-bold leading-snug">{f.value}</dd></div>
              ))}
            </dl>
          )}
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <a href="#reserve" className="tap inline-flex min-h-12 items-center gap-2 rounded-full bg-brand px-6 font-bold text-[#1d1b19] hover:bg-[#ffa04d]"><MessageCircle size={18} /> {d.button || 'Reserve your place'}</a>
            {d.options.length > 0 && <a href="#options" className="tap inline-flex min-h-12 items-center gap-2 rounded-full border border-white/35 px-6 font-semibold hover:bg-white/10">See the details <ArrowRight size={17} /></a>}
          </div>
          {d.date && (
            <div className="mt-8 w-full max-w-md rounded-2xl border border-white/15 bg-black/35 p-5 backdrop-blur-sm">
              <p className="mb-3 text-sm text-white/75">{d.dateLabel || 'Starts on'} <b className="text-white">{day}</b></p>
              <Countdown to={`${d.date}T00:00:00+05:00`} />
            </div>
          )}
        </div>
      </section>

      <section id="options" className="mx-auto grid max-w-7xl scroll-mt-20 gap-8 px-4 py-14 sm:px-6 md:py-20">
        <div className="max-w-2xl">
          <h2 className="text-3xl font-extrabold tracking-tight">{d.options.length ? d.optionsTitle || 'Choose your option' : 'Reserve your place'}</h2>
          {d.optionsNote && <p className="mt-2 text-muted">{d.optionsNote}</p>}
        </div>
        <Reserve name={name} options={d.options} whatsapp={whatsapp} button={d.button}>
          {d.included.length > 0 && (
            <ul className="mt-6 grid gap-x-6 gap-y-3 sm:grid-cols-2">
              {d.included.map((x) => <li key={x} className="flex items-start gap-2.5 text-sm font-medium"><Check size={18} className="mt-px shrink-0 text-emerald-700" /> {x}</li>)}
            </ul>
          )}
        </Reserve>
      </section>

      {d.cards.length > 0 && (
        <section className="border-y border-line bg-surface">
          <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 md:py-20">
            <h2 className="text-3xl font-extrabold tracking-tight">{d.cardsTitle || 'What you get'}</h2>
            <ul className="mt-8 grid grid-cols-[repeat(auto-fit,minmax(min(100%,17rem),1fr))] gap-x-8 gap-y-7">
              {d.cards.map((x) => (
                <li key={x.title} className="border-t-2 border-brand pt-4"><h3 className="text-lg font-bold tracking-tight">{x.title}</h3>{x.text && <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-muted">{x.text}</p>}</li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {d.faqs.length > 0 && (
        <section className="mx-auto max-w-3xl px-4 py-14 sm:px-6 md:py-20">
          <h2 className="mb-6 text-3xl font-extrabold tracking-tight">Questions</h2>
          <div className="divide-y divide-line border-y border-line">
            {d.faqs.map((f) => (
              <details key={f.q} className="group">
                <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 font-semibold [&::-webkit-details-marker]:hidden">{f.q} <ChevronDown size={18} className="shrink-0 text-muted transition-transform group-open:rotate-180" /></summary>
                <p className="whitespace-pre-line pb-5 text-sm leading-relaxed text-muted">{f.a}</p>
              </details>
            ))}
          </div>
          <a href={ask} target="_blank" rel="noopener noreferrer" className="btn-ghost mt-6 min-h-11"><MessageCircle size={17} /> Ask on WhatsApp</a>
        </section>
      )}
    </>
  );
}

export default function OfferPage(props: PageProps<'/offers/[id]'>) {
  return (
    <div className="min-h-screen overflow-x-clip">
      <PublicHeader />
      <main>
        <Suspense fallback={<div className="h-[80vh] bg-[#171310]" />}>
          <Content {...props} />
        </Suspense>
      </main>
      <PublicFooter />
    </div>
  );
}
