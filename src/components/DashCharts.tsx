import type { ReactNode } from 'react';
import { CountUp } from './CountUp';

/** Round top of an axis with four equal, whole steps. */
function top(max: number) {
  if (max <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(max / 4));
  for (const k of [1, 2, 3, 4, 5, 6, 8, 10]) if (Number.isInteger(k * p) && k * p * 4 >= max) return k * p * 4;
  return Math.ceil(max / 4) * 4;
}

export type Bar = { label: string; tip: string; value: number };

/** Bars that grow from zero. Point at, or tab to, a bar for its exact number. */
export function Bars({ data, every = 1, label }: { data: Bar[]; every?: number; label: string }) {
  const max = top(Math.max(0, ...data.map((d) => d.value)));
  return (
    <div className="bars" role="group" aria-label={label}>
      <div className="bars-axis" aria-hidden>
        {[4, 3, 2, 1, 0].map((i) => <span key={i}>{((max / 4) * i).toLocaleString('en-US')}</span>)}
      </div>
      <div className="bars-plot">
        {data.map((d, i) => (
          <span key={i} className="bar" tabIndex={0} role="img" aria-label={d.tip} data-tip={d.tip} style={{ '--h': d.value / max, '--i': i } as React.CSSProperties}>
            <i />
            <u aria-hidden>{i % every ? '' : d.label}</u>
          </span>
        ))}
      </div>
    </div>
  );
}

const SEG = ['var(--color-brand)', '#f9c27a', 'var(--color-ink)', '#8d867f', 'color-mix(in srgb, var(--color-muted) 35%, transparent)'];

/** A ring of up to five parts (the rest is "Others"), drawn round from the top. */
export function Ring({ parts, unit }: { parts: { label: string; value: number }[]; unit: string }) {
  const sorted = [...parts].filter((p) => p.value > 0).sort((a, b) => b.value - a.value);
  const rest = sorted.slice(4).reduce((n, p) => n + p.value, 0);
  const shown = sorted.length > 5 ? [...sorted.slice(0, 4), { label: 'Others', value: rest }] : sorted;
  const total = shown.reduce((n, p) => n + p.value, 0);
  if (!total) return <p className="py-10 text-center text-sm text-muted">Nothing to show yet.</p>;
  const P = 2 * Math.PI * 46;
  const before = shown.map((_, i) => shown.slice(0, i).reduce((n, p) => n + p.value, 0) / total);
  return (
    <div className="flex flex-wrap items-center justify-center gap-5">
      <div className="relative w-44 shrink-0">
        <svg viewBox="0 0 120 120" aria-hidden className="block w-full">
          {shown.map((p, i) => {
            const len = Math.max(1, (p.value / total) * P - (shown.length > 1 ? 2 : 0));
            return (
              <circle key={p.label} className="ring-seg" cx="60" cy="60" r="46" fill="none" stroke={SEG[i]} strokeWidth="17" strokeDasharray={`${len} ${P}`} transform={`rotate(${before[i] * 360 - 90} 60 60)`} style={{ '--len': len, animationDelay: `${0.15 + before[i] * 0.55}s` } as React.CSSProperties} />
            );
          })}
        </svg>
        <span className="absolute inset-0 grid place-content-center text-center">
          <b className="text-2xl tracking-tight"><CountUp to={total} /></b>
          <small className="text-xs text-muted">{unit}</small>
        </span>
      </div>
      <ul className="min-w-[11rem] flex-1 text-[13px]">
        {shown.map((p, i) => (
          <li key={p.label} className="flex items-center gap-2.5 py-1.5">
            <i className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: SEG[i] }} />
            <span className="min-w-0 flex-1 truncate" title={p.label}>{p.label}</span>
            <b><CountUp to={p.value} /></b>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Spark({ data }: { data: number[] }) {
  const max = Math.max(...data), min = Math.min(...data);
  const pts = data.map((v, i) => [(i * 74) / (data.length - 1) + 1, 27 - ((v - min) / (max - min || 1)) * 22]);
  const len = Math.ceil(pts.slice(1).reduce((n, p, i) => n + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 4));
  return (
    <svg width="76" height="30" fill="none" aria-hidden className="hidden shrink-0 sm:block">
      <path className="spark" style={{ '--len': len } as React.CSSProperties} d={`M${pts.map((p) => p.map((n) => n.toFixed(1)).join(' ')).join('L')}`} stroke="var(--color-brand)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export type Kpi = { icon: ReactNode; label: string; value: number; suffix?: string; change: ReactNode; weeks: number[]; dark?: boolean };

/** One key number with its last seven weeks. */
export function KpiBody({ k }: { k: Kpi }) {
  return (
    <>
      <span className={`flex items-center gap-2.5 text-[13px] ${k.dark ? 'text-white/70' : 'text-muted'}`}>
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${k.dark ? 'bg-white/10 text-brand' : 'bg-brand-soft text-brand-dark'}`}>{k.icon}</span>
        {k.label}
      </span>
      <span className="mt-3.5 flex items-end justify-between gap-2">
        <span className="min-w-0">
          <strong className="block text-[1.75rem] font-bold leading-none tracking-tight"><CountUp to={k.value} suffix={k.suffix} /></strong>
          <small className={`mt-1.5 block text-xs ${k.dark ? 'text-white/70' : 'text-muted'}`}>{k.change}</small>
        </span>
        {k.weeks.length > 1 && <Spark data={k.weeks} />}
      </span>
    </>
  );
}

/** Where students are: a dotted map with a pin for each country. */
export function PinMap({ pins }: { pins: { name: string; count: number; x: number; y: number }[] }) {
  const most = pins[0]?.count ?? 1;
  return (
    <div>
      <div className="relative aspect-[125/52] w-full" role="img" aria-label={`Students by country: ${pins.slice(0, 8).map((p) => `${p.name} ${p.count}`).join(', ')}`}>
        <span className="dots-map absolute inset-0" />
        {pins.map((p, i) => {
          const size = 8 + Math.round(10 * Math.sqrt(p.count / most));
          return (
            <span key={p.name} title={`${p.name}: ${p.count.toLocaleString('en-US')}`} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${p.x}%`, top: `${p.y}%` }}>
              <span className="pin block rounded-full bg-brand" style={{ width: size, height: size, '--i': Math.min(i, 12) } as React.CSSProperties} />
            </span>
          );
        })}
      </div>
      <ul className="mt-4 text-[13px]">
        {pins.slice(0, 4).map((p) => (
          <li key={p.name} className="flex items-center gap-2.5 py-1.5">
            <i className="h-2.5 w-2.5 rounded-full bg-brand" />
            <span className="flex-1">{p.name}</span>
            <b><CountUp to={p.count} /></b>
          </li>
        ))}
        {!pins.length && <li className="py-4 text-center text-muted">No countries saved yet.</li>}
      </ul>
    </div>
  );
}
