import { query } from '@/lib/db';
import { reachArcs, studentsByCountry } from '@/lib/worldStudents';
import { CountUp } from '@/app/HomeSections';

/** Where our students learn from: a dotted world map with a glowing pin per country,
 *  and real totals that count up when they scroll into view. */
export async function WorldReach() {
  const [{ pins }, stats] = await Promise.all([
    studentsByCountry(),
    query<{ label: string; value: string; suffix: string }>('SELECT label, value, suffix FROM home_stats WHERE visible ORDER BY sort, key'),
  ]);
  const top = pins[0]?.count ?? 1;
  const { home, arcs } = reachArcs(pins);
  // Map is 125 × 52: arcs are drawn in that space so they keep their shape at every width.
  const X = (p: number) => (p * 125) / 100;
  const Y = (p: number) => (p * 52) / 100;

  return (
    <div className="space-y-6">
      <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand">Our students around the world</p>
      <div className="relative aspect-[125/52] w-full">
        {/* eslint-disable-next-line @next/next/no-img-element -- a static SVG, nothing to optimise */}
        <img src="/world-dots.svg" alt="" className="absolute inset-0 h-full w-full opacity-25" />
        {/* A soft light sweeping across the dots */}
        <span className="map-sweep pointer-events-none absolute inset-0" aria-hidden />
        {/* Arcs from Karachi that draw themselves, carry a light along, fade and start again */}
        <svg viewBox="0 0 125 52" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden>
          <defs>
            <linearGradient id="arc-fade" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor="#f48a33" stopOpacity="0.15" />
              <stop offset="0.5" stopColor="#f7a866" stopOpacity="0.95" />
              <stop offset="1" stopColor="#f48a33" stopOpacity="0.15" />
            </linearGradient>
          </defs>
          {arcs.map((a, i) => {
            const x1 = X(home.x), y1 = Y(home.y), x2 = X(a.x), y2 = Y(a.y);
            const lift = Math.min(18, Math.hypot(x2 - x1, y2 - y1) * 0.35);
            const d = `M${x1.toFixed(2)},${y1.toFixed(2)} Q${((x1 + x2) / 2).toFixed(2)},${(Math.min(y1, y2) - lift).toFixed(2)} ${x2.toFixed(2)},${y2.toFixed(2)}`;
            const delay = `${((i * 0.55) % 6).toFixed(2)}s`;
            return (
              <g key={a.name}>
                <path d={d} pathLength={1} fill="none" stroke="url(#arc-fade)" strokeWidth={0.28} strokeLinecap="round" className="map-arc" style={{ animationDelay: delay }} />
                <circle r={0.55} fill="#fff" className="map-arc-dot" style={{ animationDelay: delay }}>
                  <animateMotion dur="6s" begin={delay} repeatCount="indefinite" keyPoints="0;1;1" keyTimes="0;0.4;1" calcMode="linear" path={d} />
                </circle>
                <circle cx={x2} cy={y2} r={0.5} fill="#f48a33" className="map-arc-end" style={{ animationDelay: delay }} />
              </g>
            );
          })}
          <circle cx={X(home.x)} cy={Y(home.y)} r={0.9} fill="#f48a33" />
        </svg>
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

      {stats.length > 0 && (
        <div className={`grid grid-cols-2 gap-3 ${stats.length >= 4 ? 'sm:grid-cols-4' : stats.length === 3 ? 'sm:grid-cols-3' : ''}`}>
          {stats.map((s) => (
            <div key={s.label} className="rounded-2xl border border-white/10 bg-white/5 p-4 text-center">
              <p className="text-3xl font-extrabold text-brand sm:text-4xl"><CountUp to={Number(s.value)} suffix={s.suffix} /></p>
              <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-white/70">{s.label}</p>
            </div>
          ))}
        </div>
      )}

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
