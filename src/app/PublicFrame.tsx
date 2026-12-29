import { Suspense } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { CircleUser, GraduationCap, Mail, MapPin, Phone } from 'lucide-react';
import { getCurrentUser, homeFor } from '@/lib/auth';
import { INSTITUTE } from '@/lib/institute';
import { ThemeToggle } from '@/components/ThemeToggle';
import { SocialIcon } from '@/components/SocialIcon';
import { BackButton } from '@/components/BackButton';
import { query } from '@/lib/db';
import { openCampaigns } from '@/lib/campaigns';
import { NavMenu, type NavProgramme } from './NavMenu';

/** Contact strip and header of the public pages (home, course pages). */
export function PublicHeader() {
  return (
    <>
      {/* Contact strip */}
      <div className="public-chrome bg-night text-xs text-white/70">
        <div className="mx-auto flex h-9 max-w-6xl items-center gap-5 overflow-x-auto px-4 [scrollbar-width:none] sm:px-6">
          {INSTITUTE.phones.map((p) => (
            <a key={p} href={`tel:${p.replace(/-/g, '')}`} className="flex shrink-0 items-center gap-1.5 hover:text-white">
              <Phone size={13} className="text-brand" /> {p}
            </a>
          ))}
          <a href={`mailto:${INSTITUTE.email}`} className="flex shrink-0 items-center gap-1.5 hover:text-white">
            <Mail size={13} className="text-brand" /> {INSTITUTE.email}
          </a>
          <span className="ml-auto hidden shrink-0 items-center gap-3 sm:flex">
            {INSTITUTE.social.map(([n, u]) => (
              <a key={n} href={u} target="_blank" rel="noopener noreferrer" aria-label={n} className="transition hover:-translate-y-0.5 hover:text-brand">
                <SocialIcon name={n} />
              </a>
            ))}
          </span>
        </div>
      </div>

      <header className="public-chrome sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-[72px] max-w-7xl min-[1360px]:max-w-[1480px] items-center gap-2 px-4 min-[400px]:gap-4 sm:px-6">
          <Link href="/" className="flex shrink-0 items-center gap-3">
            <Image className="logo-img" src="/logo.png" alt="" width={50} height={35} priority style={{ height: 'auto' }} />
            <span className="hidden border-l border-line pl-3 leading-none sm:block">
              <span className="block text-xl font-extrabold tracking-tight text-brand">AL MIDRAR</span>
              <span className="mt-1 block whitespace-nowrap text-[12px] font-semibold tracking-[0.12em] text-muted min-[1360px]:max-[1535px]:hidden">PURPOSE | PERCEPTION | PEACE</span>
            </span>
          </Link>
          <BackButton />
          <Suspense fallback={<NavMenu programmes={[]} />}>
            <Nav />
          </Suspense>
          <div className="ml-auto flex shrink-0 items-center gap-2 min-[1360px]:ml-4">
            <ThemeToggle />
            <Suspense fallback={<GuestButtons />}>
              <AccountButton />
            </Suspense>
          </div>
        </div>
      </header>

    </>
  );
}

export function PublicFooter() {
  return (
      <footer className="public-chrome bg-night text-white">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:grid-cols-2 sm:px-6 lg:grid-cols-[1.5fr_1fr_1.2fr_1.3fr]">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-white">
                <Image src="/logo.png" alt="" width={34} height={24} style={{ height: 'auto' }} />
              </span>
              <span className="font-bold tracking-tight">{INSTITUTE.name}</span>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-white/60">
              Empowering faith, embracing knowledge. Islamic education that strengthens faith, builds purpose and inspires meaningful lives.
            </p>
            <div className="mt-5 flex gap-2">
              {INSTITUTE.social.map(([name, href]) => (
                <a key={name} href={href} target="_blank" rel="noopener noreferrer" aria-label={name} className="grid h-9 w-9 place-items-center rounded-full bg-white/10 text-xs font-bold hover:bg-brand">
                  <SocialIcon name={name} size={15} />
                </a>
              ))}
            </div>
          </div>
          <div className="space-y-2.5 text-sm text-white/70">
            <p className={footHead}>Quick links</p>
            <Link href="/" className="block hover:text-white">Home</Link>
            <Link href="/#courses" className="block hover:text-white">Courses</Link>
            <Link href="/#teachers" className="block hover:text-white">Instructors</Link>
            <Link href="/counseling" className="block hover:text-white">Counseling</Link>
            <Link href="/#welfare" className="block hover:text-white">Welfare</Link>
            <Link href="/blog" className="block hover:text-white">Blogs</Link>
            <Link href="/faqs" className="block hover:text-white">FAQs</Link>
            <Link href="/#verify" className="block hover:text-white">Verify a number</Link>
            <Link href="/verify" className="block hover:text-white">Check a certificate</Link>
            <Link href="/signup" className="block hover:text-white">Join LMS</Link>
            <Link href="/download" className="block hover:text-white">Get the app</Link>
          </div>
          <div className="space-y-2.5 text-sm text-white/70">
            <p className={footHead}>Courses</p>
            <Suspense fallback={null}>
              <FooterCourses />
            </Suspense>
          </div>
          <div className="space-y-3 text-sm text-white/70">
            <p className={footHead}>Contact us</p>
            <div>
              <p className="text-xs font-semibold text-white/40">Pakistan</p>
              {INSTITUTE.phones.map((p) => (
                <a key={p} href={`tel:${p.replace(/-/g, '')}`} className="flex items-center gap-2 hover:text-white">
                  <Phone size={14} /> {p}
                </a>
              ))}
            </div>
            <div>
              <p className="text-xs font-semibold text-white/40">USA</p>
              <a href={`tel:${INSTITUTE.usa.replace(/[^\d+]/g, '')}`} className="flex items-center gap-2 hover:text-white">
                <Phone size={14} /> {INSTITUTE.usa}
              </a>
            </div>
            <a href={`mailto:${INSTITUTE.email}`} className="flex items-center gap-2 hover:text-white">
              <Mail size={14} /> {INSTITUTE.email}
            </a>
            <p className="flex gap-2 text-white/60">
              <MapPin size={14} className="mt-0.5 shrink-0" /> {INSTITUTE.address}
            </p>
          </div>
        </div>
        <div className="border-t border-white/10">
          <p className="mx-auto flex max-w-7xl flex-wrap justify-between gap-2 px-4 py-4 text-xs text-white/40 sm:px-6">
            <span>© {INSTITUTE.name}. All rights reserved.</span>
            <span className="flex gap-4">
              <Link href="/terms" className="hover:text-white">Terms &amp; conditions</Link>
              <Link href="/faqs" className="hover:text-white">FAQs</Link>
              <a href={INSTITUTE.site} target="_blank" rel="noopener noreferrer" className="hover:text-white">almidrar.com</a>
            </span>
          </p>
        </div>
      </footer>
  );
}

const footHead = 'mb-3 text-xs font-semibold uppercase tracking-wider text-white/40';

/** The public programmes, for the footer. */
async function FooterCourses() {
  const rows = await query<{ id: string; title: string }>(
    `SELECT q.id, q.title FROM qualifications q
      WHERE NOT q.archived AND EXISTS (SELECT 1 FROM courses c JOIN batches b ON b.course_id = c.id
                 WHERE c.qualification_id = q.id AND NOT c.archived AND NOT b.archived AND b.status IN ('published', 'coming_soon'))
      ORDER BY q.sort, q.id LIMIT 8`
  );
  return rows.map((r) => (
    <Link key={r.id} href={`/?programme=${r.id}#courses`} className="block hover:text-white">{r.title}</Link>
  ));
}

const pill = 'inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-5 py-2.5 text-[13px] font-bold uppercase tracking-wide transition';

function GuestButtons() {
  return (
    <>
      <Link href="/login" className={`${pill} border-2 border-ink text-ink hover:border-brand hover:text-brand max-sm:hidden`}>
        <CircleUser size={16} /> Login
      </Link>
      <Link
        href="/signup"
        className={`${pill} bg-brand text-white shadow-lg shadow-brand/25 hover:bg-brand-dark`}
      >
        <GraduationCap size={17} /> Join LMS
      </Link>
    </>
  );
}

async function AccountButton() {
  const user = await getCurrentUser();
  if (!user) return <GuestButtons />;
  const initials = user.name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('');
  return (
    <Link href={homeFor(user.role)} className={`${pill} border-2 border-ink py-1.5 pl-1.5 text-ink hover:border-brand hover:text-brand max-sm:pr-1.5`} title={user.name}>
      <span className="grid h-7 w-7 place-items-center rounded-full bg-brand text-[12px] text-white">{initials}</span>
      <span className="max-sm:sr-only">{user.role === 'student' ? 'My courses' : 'Dashboard'}</span>
    </Link>
  );
}

/** Programmes and their public courses for the Courses dropdown. */
async function Nav() {
  const rows = await query<{ qid: string; qual: string; bid: string; course: string }>(
    `SELECT q.id AS qid, q.title AS qual, b.id AS bid, c.title AS course
       FROM batches b JOIN courses c ON c.id = b.course_id JOIN qualifications q ON q.id = c.qualification_id
      WHERE NOT b.archived AND NOT c.archived AND NOT q.archived AND b.status IN ('published', 'coming_soon')
      ORDER BY q.sort, q.id, c.sort, c.id, b.sort, b.id`
  );
  const map = new Map<number, NavProgramme>();
  for (const r of rows) {
    const p = map.get(Number(r.qid)) ?? { id: Number(r.qid), title: r.qual, courses: [] };
    p.courses.push({ id: Number(r.bid), title: r.course });
    map.set(p.id, p);
  }
  const offers = (await openCampaigns()).slice(0, 3).map((c) => ({ id: c.id, title: [c.title, c.accent].filter(Boolean).join(' ').replace(/[.\s]+$/, '') }));
  return <NavMenu programmes={[...map.values()]} offers={offers} />;
}
