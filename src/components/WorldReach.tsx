import { queryOne } from '@/lib/db';
import { studentsByCountry } from '@/lib/worldStudents';
import { CountUp } from '@/app/HomeSections';

/** Where our students learn from: a dotted world map with a glowing pin per country,
 *  and real totals that count up when they scroll into view. */
export async function WorldReach() {
  const [{ pins, total }, r] = await Promise.all([
    studentsByCountry(),
    queryOne<{ courses: string; certs: string }>(
      `SELECT (SELECT count(*) FROM courses WHERE NOT archived) AS courses,
              (SELECT count(*) FROM certificates WHERE NOT revoked) AS certs`
    ),
  ]);
  const top = pins[0]?.count ?? 1;
  const numbers = [
    ['Students', total, '+'],
    ['Countries', pins.length, ''],
    ['Courses', Number(r?.courses ?? 0), ''],
    ['Certificates', Number(r?.certs ?? 0), '+'],
  ] as const;

  return (
    <div className="space-y-6">
      <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand">Our students around the world</p>
      <div className="relative aspect-[125/52] w-full">
        {/* eslint-disable-next-line @next/next/no-img-element -- a static SVG, nothing to optimise */}
        <img src="/world-dots.svg" alt="" className="absolute inset-0 h-full w-full opacity-25" />
        {pins.map((p, i) => {
          const size = 8 + Math.round(10 * Math.sqrt(p.count / top));
          return (
            <span
              key={p.name}
              title={`${p.name}: ${p.count.toLocaleString('en-US')} student${p.count === 1 ? '' : 's'}`}
              className="group absolute -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${p.x}%`, top: `${p.y}%` }}
            >
              <span
                className="absolute inset-0 animate-ping rounded-full bg-brand/60"
                style={{ animationDelay: `${(i % 6) * 0.35}s`, animationDuration: '2.4s' }}
              />
              <span className="relative block rounded-full bg-brand shadow-[0_0_12px_rgba(244,138,51,0.9)]" style={{ width: size, height: size }} />
              <span className="pointer-events-none absolute bottom-full left-1/2 mb-2 hidden -translate-x-1/2 whitespace-nowrap rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-night group-hover:block">
                {p.name} · {p.count.toLocaleString('en-US')}
              </span>
            </span>
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {numbers.map(([k, v, suffix]) => (
          <div key={k} className="rounded-2xl border border-white/10 bg-white/5 p-4 text-center">
            <p className="text-3xl font-extrabold text-brand sm:text-4xl"><CountUp to={v} suffix={suffix} /></p>
            <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-white/70">{k}</p>
          </div>
        ))}
      </div>

      {pins.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {pins.slice(0, 8).map((p) => (
            <li key={p.name} className="flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-sm">
              <span className="h-2 w-2 rounded-full bg-brand" />
              {p.name}
              <span className="font-bold text-brand"><CountUp to={p.count} /></span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
