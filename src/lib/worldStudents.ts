import 'server-only';
import DottedMap from 'dotted-map/without-countries';
import { query } from '@/lib/db';
import { countryOf } from '@/lib/countries';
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
