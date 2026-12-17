import { Suspense } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, GraduationCap, LogIn, Mail, MapPin, Phone } from 'lucide-react';
import { getCurrentUser, homeFor } from '@/lib/auth';
import { INSTITUTE } from '@/lib/institute';
import { ThemeToggle } from '@/components/ThemeToggle';

/** Contact strip and header of the public pages (home, course pages). */
export function PublicHeader() {
  return (
    <>
      {/* Contact strip */}
      <div className="bg-night text-xs text-white/70">
        <div className="mx-auto flex h-9 max-w-6xl items-center gap-5 overflow-x-auto px-4 [scrollbar-width:none] sm:px-6">
          {INSTITUTE.phones.map((p) => (
            <a key={p} href={`tel:${p.replace(/-/g, '')}`} className="flex shrink-0 items-center gap-1.5 hover:text-white">
              <Phone size={13} className="text-brand" /> {p}
            </a>
          ))}
          <a href={`mailto:${INSTITUTE.email}`} className="flex shrink-0 items-center gap-1.5 hover:text-white">
            <Mail size={13} className="text-brand" /> {INSTITUTE.email}
          </a>
          <a href={INSTITUTE.site} target="_blank" rel="noopener noreferrer" className="ml-auto hidden shrink-0 hover:text-white sm:block">
            almidrar.com
          </a>
        </div>
      </div>

      <header className="sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-[72px] max-w-6xl items-center gap-4 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-3">
            <Image className="logo-img" src="/logo.png" alt="" width={50} height={35} priority style={{ height: 'auto' }} />
            <span className="hidden border-l border-line pl-3 leading-none sm:block">
              <span className="block text-xl font-extrabold tracking-tight text-brand">AL MIDRAR</span>
              <span className="mt-1 block text-[9px] font-semibold tracking-[0.12em] text-muted">PURPOSE | PERCEPTION | PEACE</span>
            </span>
          </Link>
          <nav className="ml-auto hidden gap-6 text-[13px] font-semibold uppercase tracking-wide text-ink/80 lg:flex">
            <Link href="/#courses" className="hover:text-brand">Courses</Link>
            <Link href="/#teachers" className="hover:text-brand">Teachers</Link>
            <Link href="/#join" className="hover:text-brand">How to join</Link>
            <a href={INSTITUTE.site} target="_blank" rel="noopener noreferrer" className="hover:text-brand">About us</a>
          </nav>
          <div className="ml-auto flex items-center gap-2 lg:ml-6">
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
      <footer className="bg-night text-white">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-white">
                <Image src="/logo.png" alt="" width={34} height={24} style={{ height: 'auto' }} />
              </span>
              <span className="font-bold tracking-tight">{INSTITUTE.name}</span>
            </div>
            <p className="mt-4 flex gap-2 text-sm text-white/60">
              <MapPin size={16} className="mt-0.5 shrink-0" /> {INSTITUTE.address}
            </p>
          </div>
          <div className="space-y-2 text-sm text-white/70">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-white/40">Contact</p>
            {INSTITUTE.phones.map((p) => (
              <a key={p} href={`tel:${p.replace(/-/g, '')}`} className="flex items-center gap-2 hover:text-white">
                <Phone size={15} /> {p}
              </a>
            ))}
            <a href={`mailto:${INSTITUTE.email}`} className="flex items-center gap-2 hover:text-white">
              <Mail size={15} /> {INSTITUTE.email}
            </a>
          </div>
          <div className="space-y-2 text-sm text-white/70">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-white/40">Links</p>
            <a href={INSTITUTE.site} target="_blank" rel="noopener noreferrer" className="block hover:text-white">almidrar.com</a>
            <Link href="/login" className="block hover:text-white">Sign in</Link>
            <Link href="/verify" className="block hover:text-white">Check a certificate</Link>
          </div>
        </div>
        <p className="border-t border-white/10 py-4 text-center text-xs text-white/40">
          © {INSTITUTE.name}
        </p>
      </footer>
  );
}

function GuestButtons() {
  return (
    <>
      <Link href="/login" className="btn hidden rounded-full border-2 border-ink px-4 py-1.5 text-ink hover:border-brand hover:text-brand sm:inline-flex">
        <LogIn size={15} /> Login
      </Link>
      <a href={`https://wa.me/${INSTITUTE.whatsapp}`} target="_blank" rel="noopener noreferrer" className="btn-primary rounded-full px-4 py-2">
        <GraduationCap size={16} /> Join LMS
      </a>
    </>
  );
}

async function AccountButton() {
  const user = await getCurrentUser();
  if (!user) return <GuestButtons />;
  return (
    <Link href={homeFor(user.role)} className="btn-primary rounded-full px-4 py-2">
      {user.role === 'student' ? 'My courses' : 'Admin panel'} <ArrowRight size={15} />
    </Link>
  );
}

