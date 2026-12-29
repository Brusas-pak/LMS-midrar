'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { ChevronDown, Menu, X } from 'lucide-react';

export type NavProgramme = { id: number; title: string; courses: { id: number; title: string }[] };

const ABOUT = [
  ['About Al Midrar', 'https://almidrar.com/about-al-midrar-institute/'],
  ['almidrar.com', 'https://almidrar.com/'],
] as const;

const item = 'flex items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-2 transition-colors hover:bg-night hover:text-white';

/** Dropdown menu: opens on hover or keyboard focus with a short slide; a menu button on phones. */
export function NavMenu({ programmes, offers = [] }: { programmes: NavProgramme[]; offers?: { id: number; title: string }[] }) {
  const [mobile, setMobile] = useState(false);
  return (
    <>
      <nav className="ml-auto hidden items-center gap-1 text-[13px] font-semibold uppercase tracking-wide text-ink/85 min-[1360px]:flex">
        <Drop label="Courses" href="/#courses">
          <Link href="/#courses" className="block rounded-lg px-3 py-2 font-bold hover:bg-paper hover:text-brand">All courses</Link>
          {programmes.map((p) => (
            <div key={p.id} className="border-t border-line pt-1 mt-1">
              <Link href={`/?programme=${p.id}#courses`} className="block rounded-lg px-3 py-2 font-bold hover:bg-paper hover:text-brand">
                {p.title}
              </Link>
              {p.courses.map((c) => (
                <Link key={c.id} href={`/courses/${c.id}`} className="flex items-center gap-2 rounded-lg px-3 py-1.5 font-medium text-muted hover:bg-paper hover:text-brand">
                  <span className="h-px w-2 bg-brand" /> {c.title}
                </Link>
              ))}
            </div>
          ))}
        </Drop>
        <Link href="/#teachers" className={item}>Instructors</Link>
        <Link href="/#welfare" className={item}>Welfare</Link>
        {offers.length === 1 && <Link href={`/offers/${offers[0].id}`} className={item}>{offers[0].title.split(' ')[0]}</Link>}
        {offers.length > 1 && (
          <Drop label="Offers">
            {offers.map((o) => <Link key={o.id} href={`/offers/${o.id}`} className="block rounded-lg px-3 py-2 font-medium hover:bg-paper hover:text-brand">{o.title}</Link>)}
          </Drop>
        )}
        <Link href="/counseling" className={item}>Counseling</Link>
        <Link href="/#join" className={item}>How to join</Link>
        <Drop label="About">
          <Link href="/blog" className="block rounded-lg px-3 py-2 font-medium hover:bg-paper hover:text-brand">Blogs</Link>
          {ABOUT.map(([t, u]) => (
            <a key={u} href={u} target="_blank" rel="noopener noreferrer" className="block rounded-lg px-3 py-2 font-medium hover:bg-paper hover:text-brand">
              {t}
            </a>
          ))}
        </Drop>
      </nav>

      <button type="button" onClick={() => setMobile(true)} aria-label="Open menu" className="order-last grid h-9 w-9 place-items-center rounded-full border border-line min-[1360px]:hidden">
        <Menu size={18} />
      </button>
      {mobile &&
        createPortal(
        <div className="fixed inset-0 z-50 min-[1360px]:hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMobile(false)} />
          <div className="slide-in absolute inset-y-0 right-0 w-80 max-w-[85vw] overflow-y-auto bg-surface p-5 shadow-2xl">
            <button type="button" onClick={() => setMobile(false)} aria-label="Close menu" className="mb-4 ml-auto grid h-9 w-9 place-items-center rounded-full border border-line">
              <X size={18} />
            </button>
            <div className="space-y-1 text-sm font-semibold" onClick={(e) => (e.target as HTMLElement).closest('a') && setMobile(false)}>
              <Link href="/#courses" className="block rounded-lg px-3 py-2.5 hover:bg-paper">All courses</Link>
              {programmes.map((p) => (
                <Link key={p.id} href={`/?programme=${p.id}#courses`} className="block rounded-lg px-3 py-2 pl-6 font-medium text-muted hover:bg-paper">
                  {p.title}
                </Link>
              ))}
              <Link href="/#teachers" className="block rounded-lg px-3 py-2.5 hover:bg-paper">Instructors</Link>
              <Link href="/#welfare" className="block rounded-lg px-3 py-2.5 hover:bg-paper">Welfare</Link>
              {offers.map((o) => <Link key={o.id} href={`/offers/${o.id}`} className="block rounded-lg px-3 py-2.5 hover:bg-paper">{o.title}</Link>)}
              <Link href="/counseling" className="block rounded-lg px-3 py-2.5 hover:bg-paper">Counseling</Link>
              <Link href="/#join" className="block rounded-lg px-3 py-2.5 hover:bg-paper">How to join</Link>
              <Link href="/blog" className="block rounded-lg px-3 py-2.5 hover:bg-paper">Blogs</Link>
              {ABOUT.map(([t, u]) => (
                <a key={u} href={u} target="_blank" rel="noopener noreferrer" className="block rounded-lg px-3 py-2.5 hover:bg-paper">{t}</a>
              ))}
              <Link href="/login" className="mt-3 block rounded-lg border border-line px-3 py-2.5 text-center">Login</Link>
              <Link href="/signup" className="block rounded-lg bg-brand px-3 py-2.5 text-center text-white">Join LMS</Link>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}

function Drop({ label, href, children }: { label: string; href?: string; children: React.ReactNode }) {
  const head = (
    <>
      {label} <ChevronDown size={14} className="transition-transform duration-300 group-hover:rotate-180 group-focus-within:rotate-180" />
    </>
  );
  return (
    <div className="group relative">
      {href ? <Link href={href} className={item}>{head}</Link> : <button type="button" className={`${item} uppercase`}>{head}</button>}
      {/* the padding bridges the gap so the menu stays open while the pointer moves down */}
      <div className="invisible absolute left-0 top-full z-40 pt-3 opacity-0 transition-all duration-200 ease-out translate-y-2 group-hover:visible group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:visible group-focus-within:translate-y-0 group-focus-within:opacity-100">
        <div className="max-h-[70svh] w-72 overflow-y-auto rounded-2xl border border-line bg-surface p-2 text-[13px] normal-case tracking-normal shadow-2xl shadow-black/10">
          {children}
        </div>
      </div>
    </div>
  );
}
