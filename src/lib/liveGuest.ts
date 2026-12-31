import 'server-only';
import { audit, query } from '@/lib/db';
import { isStaffKey, isStudentKey } from '@/lib/zoom';

type Person = { id: string; key: string; name: string };
const plain = (s: string) => s.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 60);

/** What the host's page sends about people in the meeting: only what is needed, and not too much of it. */
export function cleanPeople(raw: unknown): Person[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 300).flatMap((p) => {
    const id = String((p as Person)?.id ?? '');
    return /^\d{1,19}$/.test(id) ? [{ id, key: String((p as Person).key ?? '').slice(0, 40), name: String((p as Person).name ?? '').slice(0, 120) }] : [];
  });
}

/**
 * Who in the meeting did not come through the LMS (somebody passed the Zoom link on)? The server gives everybody it
 * lets in a mark that a Zoom link cannot carry. Should Zoom not hand a mark over, a person who is in this class in the
 * LMS right now is known by name, once for each such student; so nobody who belongs there is put out by mistake.
 * A teacher or admin who came with the Zoom app is known by name too, but nobody gets by with the host's own name.
 */
export async function outsiders(activityId: number, people: Person[], by: number): Promise<string[]> {
  const marked = new Map<string, number>();
  const rest: Person[] = [];
  for (const p of people) {
    if (isStudentKey(activityId, p.key) || isStaffKey(activityId, p.key)) marked.set(plain(p.name), (marked.get(plain(p.name)) ?? 0) + 1);
    else rest.push(p);
  }
  if (!rest.length) return [];
  const inside = await query<{ name: string; staff: boolean }>(
    `SELECT u.name, false AS staff FROM live_devices d JOIN users u ON u.id = d.user_id
      WHERE d.activity_id = $1 AND d.via = 'page' AND d.updated_at > now() - interval '2 minutes'
      UNION ALL SELECT name, true FROM users WHERE role IN ('admin', 'trainer') AND active AND deleted_at IS NULL AND id <> $2`,
    [activityId, by]
  );
  const places = new Map<string, number>();
  for (const u of inside) if (!u.staff) places.set(plain(u.name), (places.get(plain(u.name)) ?? 0) + 1);
  for (const [n, c] of marked) places.set(n, (places.get(n) ?? 0) - c);
  const staff = new Set(inside.filter((u) => u.staff).map((u) => plain(u.name)));
  const out = rest.filter((p) => {
    const n = plain(p.name);
    if ((places.get(n) ?? 0) > 0) {
      places.set(n, places.get(n)! - 1);
      return false;
    }
    return !(n && staff.has(n) && !marked.has(n));
  });
  if (out.length) await audit(by, 'remove_outsider', 'activity', activityId, { names: out.map((p) => p.name).slice(0, 20) });
  return out.map((p) => p.id);
}
