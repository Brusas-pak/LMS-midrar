import { getCurrentUser } from '@/lib/auth';
import { vaultMinutesLeft } from '@/lib/zoomVault';
import { hit, tooMany } from '@/lib/rateLimit';
import { makeXlsx, type Cell } from '@/lib/xlsx';
import { deviceLine, placeLine } from '@/lib/deviceInfo';
import { deviceId, logSecurity, requestInfo } from '@/lib/securityLog';
import { chainCheck, KINDS, liveSessions, logRows, readFilter, summary } from '@/lib/securityRoom';

/** Excel of the security log. Same checks as the room: super admin with an open room pass, else 404. */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user?.superAdmin || (await vaultMinutesLeft(user, 'room')) === 0) return new Response('Not found', { status: 404 });
  const v = await hit('roomExport', user.id);
  if (!v.ok) return tooMany(v.retryAfter);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
  const f = readFilter(Object.fromEntries(new URL(req.url).searchParams), today);
  const [rows, sum, chain, sessions] = await Promise.all([logRows(f, 50000), summary(f), chainCheck(), liveSessions(2000, f.q)]);
  const pk = (d: Date | string | null) => (d ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Karachi' }).format(new Date(d)) : '');
  const label = f.range ? `${f.range.from} to ${f.range.to}` : 'Everything';

  const bytes = makeXlsx([
    {
      name: 'Summary',
      bold: [0, 2],
      widths: [34, 18],
      rows: [
        ['Al Midrar LMS security log', label],
        ['Made', pk(new Date())],
        ['What', 'Count'],
        ...Object.entries(KINDS).map(([k, t]): Cell[] => [t, sum.by[k] ?? 0]),
        [],
        ['Log check', chain.brokenAt ? `CHANGED at row ${chain.brokenAt}` : `Untouched (${chain.rows} rows)`],
      ],
    },
    {
      name: 'Log',
      bold: [0],
      freeze: true,
      widths: [20, 24, 22, 28, 18, 26, 30, 22, 14, 18, 10, 12, 10, 24, 60],
      rows: [
        ['When (PKT)', 'What', 'Name', 'Email', 'IP', 'Place', 'Device', 'Model / kind', 'Screen', 'Time zone', 'Lang', 'Lat, long', 'Postal', 'Device id', 'Browser text (User-Agent)'],
        ...rows.map((r): Cell[] => [
          pk(r.at),
          (KINDS[r.kind] ?? r.kind) + (r.by_name ? ` (by ${r.by_name})` : '') + (typeof r.info.from === 'string' ? ` (was ${r.info.from})` : ''),
          r.name ?? '',
          r.email,
          r.ip,
          placeLine(r.info),
          r.info.browser ? `${r.info.browser} on ${r.info.os}` : '',
          [r.info.model, r.info.kind].filter(Boolean).join(', '),
          String(r.info.screen ?? ''),
          String(r.info.tz ?? r.info.netTz ?? ''),
          String(r.info.lang ?? ''),
          r.info.lat ? `${r.info.lat}, ${r.info.lon}` : '',
          String(r.info.postal ?? ''),
          r.device_id,
          String(r.info.ua ?? ''),
        ]),
      ],
    },
    {
      name: 'Signed in now',
      bold: [0],
      freeze: true,
      widths: [26, 10, 40, 26, 18, 20, 20, 14],
      rows: [
        ['Name', 'Role', 'Device', 'Place', 'IP', 'Signed in', 'Last active', 'Device id'],
        ...sessions.map((s): Cell[] => [s.name, s.role, deviceLine(s.info), placeLine(s.info), s.last_ip, pk(s.created_at), pk(s.last_seen), s.device_id]),
      ],
    },
    {
      name: 'Watch list',
      bold: [0, 1 + sum.ips.length + 1],
      widths: [30, 12, 14, 22],
      rows: [
        ['IP with wrong passwords', 'Tries', 'Emails tried', 'Last'],
        ...sum.ips.map((r): Cell[] => [r.ip, Number(r.n), Number(r.emails), pk(r.last)]),
        [],
        ['Email tried', 'Tries', 'IPs', 'Last'],
        ...sum.emails.map((r): Cell[] => [r.email, Number(r.n), Number(r.ips), pk(r.last)]),
      ],
    },
  ]);
  const r = await requestInfo();
  await logSecurity('room_export', { userId: user.id, ip: r.ip, deviceId: await deviceId(), info: { period: label, rows: rows.length } });
  return new Response(bytes as unknown as BodyInit, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="security-log-${(f.range?.from ?? 'all')}.xlsx"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
