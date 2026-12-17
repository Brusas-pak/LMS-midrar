import type { ReactNode } from 'react';

/** Part of the day in Pakistan, for the greeting. */
function partOfDay() {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Asia/Karachi' }).format(new Date()));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

/** Welcome banner at the top of the student and admin home pages. */
export function Greeting({ name, line, children }: { name: string; line?: ReactNode; children?: ReactNode }) {
  const first = name.trim().split(/\s+/)[0] || name;
  return (
    <section className="rise relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand to-[#c2410c] px-6 py-7 text-white shadow-lg shadow-brand/20 sm:px-9 sm:py-9">
      <svg className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.08]" aria-hidden="true">
        <defs>
          <pattern id="greet-star" width="48" height="48" patternUnits="userSpaceOnUse">
            <g fill="none" stroke="#fff" strokeWidth="1.2">
              <rect x="12" y="12" width="24" height="24" />
              <rect x="12" y="12" width="24" height="24" transform="rotate(45 24 24)" />
            </g>
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#greet-star)" />
      </svg>
      <div className="relative">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-white/75">{partOfDay()}</p>
        <p lang="ar" dir="rtl" className="mt-2 w-fit font-[family-name:var(--font-urdu)] text-3xl leading-tight text-amber-100 sm:text-4xl">
          السلام عليكم
        </p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight sm:text-4xl">
          Welcome back, {first} <span className="inline-block origin-[70%_70%] animate-[wave_1.6s_ease-in-out_1]">👋</span>
        </h1>
        {line && <p className="mt-2 text-sm text-white/85 sm:text-base">{line}</p>}
        {children && <div className="mt-5 flex flex-wrap gap-2 text-xs">{children}</div>}
      </div>
    </section>
  );
}
