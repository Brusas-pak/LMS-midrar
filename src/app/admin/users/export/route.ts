import { getCurrentUser } from '@/lib/auth';
import { audit, query } from '@/lib/db';
import { hit, tooMany } from '@/lib/rateLimit';
import { makeXlsx, type Cell } from '@/lib/xlsx';

/**
 * Users, enrollments and the month's active students as Excel, for admins only. Every download is
 * audited and rate limited, since these sheets hold contact details.
 * Active in a month = a student who signed in, joined a live class, watched a video or started an exam in it.
 */
const pk = (d: Date | string | null) => (d ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Karachi' }).format(new Date(d)) : '');
const day = (d: Date | string | null) => (d ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'Asia/Karachi' }).format(new Date(d)) : '');

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== 'admin') return new Response('Not found', { status: 404 });
  const v = await hit('billingExport', user.id);
  if (!v.ok) return tooMany(v.retryAfter);
  const sp = new URL(req.url).searchParams;
  const kind = sp.get('kind');
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.get('month') ?? '') ? sp.get('month')! : new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit' }).format(new Date());
  const start = `${month}-01T00:00:00+05:00`;
  let bytes: Uint8Array;
  let name: string;

  if (kind === 'users') {
    const rows = await query<{ id: string; name: string; email: string; phone: string; city: string; country: string; role: string; active: boolean; approval: string; created_at: Date; last_in: Date | null }>(
      `SELECT u.id, u.name, u.email, u.phone, u.city, u.country, u.role, u.active, u.approval, u.created_at,
              (SELECT max(at) FROM security_log l WHERE l.user_id = u.id AND l.kind IN ('login', 'login_new_device')) AS last_in
         FROM users u WHERE $1::boolean OR NOT u.super_admin ORDER BY u.id`,
      [user?.superAdmin === true]
    );
    bytes = makeXlsx([{ name: 'Users', bold: [0], freeze: true, widths: [8, 26, 32, 18, 14, 14, 10, 10, 12, 16, 20], rows: [
      ['ID', 'Name', 'Email', 'WhatsApp', 'City', 'Country', 'Role', 'Status', 'Approval', 'Joined', 'Last sign-in'],
      ...rows.map((r): Cell[] => [Number(r.id), r.name, r.email, r.phone, r.city, r.country, r.role, r.active ? 'Active' : 'Disabled', r.approval, day(r.created_at), pk(r.last_in)]),
    ] }]);
    name = 'users';
  } else if (kind === 'enrollments') {
    const rows = await query<{ user_id: string; name: string; email: string; phone: string; batch_id: string; batch: string; course: string; status: string; created_at: Date; expires_at: string | null; active: boolean }>(
      `SELECT e.user_id, u.name, u.email, u.phone, e.batch_id, b.title AS batch, c.title AS course, e.status, e.created_at, e.expires_at::text, u.active
         FROM enrollments e JOIN users u ON u.id = e.user_id JOIN batches b ON b.id = e.batch_id JOIN courses c ON c.id = b.course_id
        ORDER BY c.title, b.title, u.name`
    );
    bytes = makeXlsx([{ name: 'Enrollments', bold: [0], freeze: true, widths: [8, 26, 32, 18, 26, 26, 10, 10, 16, 14, 10], rows: [
      ['User ID', 'Name', 'Email', 'WhatsApp', 'Course', 'Batch', 'Batch ID', 'Status', 'Enrolled', 'Expires', 'Account'],
      ...rows.map((r): Cell[] => [Number(r.user_id), r.name, r.email, r.phone, r.course, r.batch, `B-${r.batch_id}`, r.status, day(r.created_at), r.expires_at ?? '', r.active ? 'Active' : 'Disabled']),
    ] }]);
    name = 'enrollments';
  } else if (kind === 'active') {
    const rows = await query<{ id: string; name: string; email: string; phone: string; signins: string; classes: string; videos: string; exams: string; last_at: Date | null; batches: string | null }>(
      `WITH m AS (SELECT $1::timestamptz AS a, $1::timestamptz + interval '1 month' AS b),
       act AS (
         SELECT user_id, 'signin' AS k, at FROM security_log, m WHERE kind IN ('login', 'login_new_device') AND at >= m.a AND at < m.b AND user_id IS NOT NULL
         UNION ALL SELECT user_id, 'signin', created_at FROM sessions, m WHERE created_at >= m.a AND created_at < m.b
         UNION ALL SELECT user_id, 'class', joined_at FROM live_attendance, m WHERE joined_at >= m.a AND joined_at < m.b
         UNION ALL SELECT user_id, 'video', updated_at FROM watch_progress, m WHERE updated_at >= m.a AND updated_at < m.b
         UNION ALL SELECT user_id, 'exam', started_at FROM exam_attempts, m WHERE started_at >= m.a AND started_at < m.b)
       SELECT u.id, u.name, u.email, u.phone,
              count(*) FILTER (WHERE k = 'signin')::text AS signins, count(*) FILTER (WHERE k = 'class')::text AS classes,
              count(*) FILTER (WHERE k = 'video')::text AS videos, count(*) FILTER (WHERE k = 'exam')::text AS exams, max(act.at) AS last_at,
              (SELECT string_agg('B-' || e.batch_id || ' ' || b.title, '; ') FROM enrollments e JOIN batches b ON b.id = e.batch_id WHERE e.user_id = u.id AND e.status = 'allowed') AS batches
         FROM act JOIN users u ON u.id = act.user_id
        WHERE u.role = 'student'
        GROUP BY u.id, u.name, u.email, u.phone ORDER BY u.name`,
      [start]
    );
    const totals = await query<{ students: string; enabled: string }>(`SELECT count(*)::text AS students, count(*) FILTER (WHERE active AND approval = 'approved')::text AS enabled FROM users WHERE role = 'student'`);
    bytes = makeXlsx([
      { name: 'Summary', bold: [0], widths: [40, 14], rows: [
        ['Active students', month],
        ['Active this month (billable)', rows.length],
        ['Student accounts in total', Number(totals[0]?.students ?? 0)],
        ['Of them enabled', Number(totals[0]?.enabled ?? 0)],
        [],
        ['Active = signed in, joined a live class, watched a video or started an exam during the month (Pakistan time).'],
      ] },
      { name: 'Active students', bold: [0], freeze: true, widths: [8, 26, 32, 18, 10, 10, 10, 8, 20, 50], rows: [
        ['ID', 'Name', 'Email', 'WhatsApp', 'Sign-ins', 'Classes', 'Videos', 'Exams', 'Last activity', 'Batches'],
        ...rows.map((r): Cell[] => [Number(r.id), r.name, r.email, r.phone, Number(r.signins), Number(r.classes), Number(r.videos), Number(r.exams), pk(r.last_at), r.batches ?? '']),
      ] },
    ]);
    name = `active-students-${month}`;
  } else return new Response('Not found', { status: 404 });

  await audit(user.id, 'export', 'user', null, { report: kind, month });
  return new Response(bytes as unknown as BodyInit, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="al-midrar-${name}.xlsx"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
