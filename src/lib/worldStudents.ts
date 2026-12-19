import 'server-only';
import DottedMap from 'dotted-map/without-countries';
import { query } from '@/lib/db';
import { COUNTRIES, countryOf } from '@/lib/countries';
import MAP from '@/lib/world-map.json';

/** One pin on the home page map. Only a country and a count leave the server, never a student. */
export type WorldPin = { name: string; count: number; x: number; y: number };

/** Active students grouped by country (from the typed country, else the WhatsApp code), placed on the dotted map. */
export async function studentsByCountry(): Promise<{ pins: WorldPin[]; total: number }> {
  const rows = await query<{ dial: string; country: string; n: string }>(
    `SELECT left(phone, 5) AS dial, country, count(*) AS n
       FROM users WHERE role = 'student' AND active
      GROUP BY 1, 2`
  );
  const counts = new Map<string, { count: number; lat: number; lng: number }>();
  let total = 0;
  for (const r of rows) {
    const n = Number(r.n);
    total += n;
    const c = countryOf(r.dial, r.country);
    if (!c) continue;
    const hit = counts.get(c.name) ?? { count: 0, lat: c.lat, lng: c.lng };
    hit.count += n;
    counts.set(c.name, hit);
  }

  const map = new DottedMap({ map: MAP as never });
  for (const [name, v] of counts) map.addPin({ lat: v.lat, lng: v.lng, data: name });
  const where = new Map<string, { x: number; y: number }>();
  for (const p of map.getPoints() as { x: number; y: number; data?: unknown }[]) {
    if (typeof p.data === 'string') where.set(p.data, { x: (p.x / MAP.width) * 100, y: (p.y / MAP.height) * 100 });
  }

  const pins = [...counts]
    .map(([name, v]) => ({ name, count: v.count, ...(where.get(name) ?? { x: -1, y: -1 }) }))
    .filter((p) => p.x >= 0)
    .sort((a, b) => b.count - a.count);
  return { pins, total };
}

/** Where the map's arcs start: Karachi, home of the institute. */
const HOME = { lat: 24.86, lng: 67.0 };
/** Countries the arcs reach besides those of real students (the institute's own reach, for the animation only). */
const REACH = ['United States', 'Canada', 'United Kingdom', 'United Arab Emirates', 'Saudi Arabia', 'Qatar', 'Malaysia', 'Australia', 'South Africa', 'Germany'];

export type WorldArc = { name: string; x: number; y: number };

/** Arc ends on the map (percent of width/height), real student countries first, then the reach list; Karachi is the start. */
export function reachArcs(pins: WorldPin[], max = 12): { home: { x: number; y: number }; arcs: WorldArc[] } {
  const names = [...new Set([...pins.map((p) => p.name), ...REACH])].filter((n) => n !== 'Pakistan').slice(0, max);
  const map = new DottedMap({ map: MAP as never });
  map.addPin({ lat: HOME.lat, lng: HOME.lng, data: '__home' });
  for (const n of names) {
    const c = COUNTRIES.find((k) => k.name === n);
    if (c) map.addPin({ lat: c.lat, lng: c.lng, data: n });
  }
  const at = new Map<string, { x: number; y: number }>();
  for (const p of map.getPoints() as { x: number; y: number; data?: unknown }[]) {
    if (typeof p.data === 'string') at.set(p.data, { x: (p.x / MAP.width) * 100, y: (p.y / MAP.height) * 100 });
  }
  const home = at.get('__home') ?? { x: 70, y: 45 };
  return { home, arcs: names.flatMap((n) => (at.has(n) ? [{ name: n, ...at.get(n)! }] : [])) };
}
