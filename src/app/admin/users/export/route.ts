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
    // One row per enrollment, like the old LMS's export, plus fees and last sign-in.
    type Row = {
      user_id: string; name: string; email: string; phone: string; city: string; country: string; active: boolean; approval: string;
      course_id: string; course: string; batch_id: string; batch: string; batch_status: string; status: string; expires_at: string | null;
      created_at: Date; self: boolean; by_name: string | null; changed_at: Date | null; changed_by: string | null;
      billed: string | null; paid: string | null; currency: string | null; last_in: Date | null;
    };
    const rows = await query<Row>(
      `SELECT e.user_id, u.name, u.email, u.phone, u.city, u.country, u.active, u.approval,
              c.id AS course_id, c.title AS course, b.id AS batch_id, b.title AS batch, b.status AS batch_status,
              e.status, e.expires_at::text, e.created_at, (e.enrolled_by = e.user_id) AS self, eb.name AS by_name,
              ch.at AS changed_at, cu.name AS changed_by,
              f.billed::text, f.paid::text, f.currency,
              (SELECT max(at) FROM security_log l WHERE l.user_id = u.id AND l.kind IN ('login', 'login_new_device')) AS last_in
         FROM enrollments e
         JOIN users u ON u.id = e.user_id
         JOIN batches b ON b.id = e.batch_id
         JOIN courses c ON c.id = b.course_id
         LEFT JOIN users eb ON eb.id = e.enrolled_by
         LEFT JOIN LATERAL (SELECT a.at, a.user_id FROM audit_log a WHERE a.entity = 'enrollment' AND a.entity_id = e.id ORDER BY a.at DESC LIMIT 1) ch ON true
         LEFT JOIN users cu ON cu.id = ch.user_id
         LEFT JOIN LATERAL (
           SELECT sum(i.amount) AS billed, min(i.currency) AS currency,
                  (SELECT COALESCE(sum(p.amount), 0) FROM payments p JOIN invoices i2 ON i2.id = p.invoice_id
                    WHERE NOT p.voided AND NOT i2.cancelled AND i2.user_id = e.user_id AND i2.batch_id = e.batch_id) AS paid
             FROM invoices i WHERE i.user_id = e.user_id AND i.batch_id = e.batch_id AND NOT i.cancelled) f ON true
        WHERE $1::boolean OR NOT u.super_admin
        ORDER BY c.title, b.title, u.name`,
      [user?.superAdmin === true]
    );
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
    const state = (r: Row) => (r.status === 'blocked' ? 'Blocked' : r.expires_at && r.expires_at < today ? 'Expired' : 'Allowed');
    const fees = (r: Row) => {
      const billed = Number(r.billed ?? 0);
      const paid = Number(r.paid ?? 0);
      if (!billed) return 'No invoice';
      return paid >= billed ? 'Paid' : paid > 0 ? 'Part paid' : 'Unpaid';
    };
    const BATCH: Record<string, string> = { published: 'Published', private: 'Private', coming_soon: 'Coming soon', draft: 'Draft' };
    const count = (f: (r: Row) => boolean) => rows.filter(f).length;
    bytes = makeXlsx([
      { name: 'Summary', bold: [0], widths: [34, 14], rows: [
        ['Enrollments', today],
        ['Enrollment rows', rows.length],
        ['Different students', new Set(rows.map((r) => r.user_id)).size],
        ['Different batches', new Set(rows.map((r) => r.batch_id)).size],
        ['Allowed', count((r) => state(r) === 'Allowed')],
        ['Expired', count((r) => state(r) === 'Expired')],
        ['Blocked', count((r) => state(r) === 'Blocked')],
        ['Fees paid', count((r) => fees(r) === 'Paid')],
        ['Fees part paid', count((r) => fees(r) === 'Part paid')],
        ['Fees unpaid', count((r) => fees(r) === 'Unpaid')],
        ['No invoice', count((r) => fees(r) === 'No invoice')],
      ] },
      { name: 'Enrollments', bold: [0], freeze: true, widths: [8, 24, 30, 16, 12, 12, 10, 10, 26, 9, 22, 12, 10, 18, 22, 12, 18, 20, 12, 12, 10, 12, 18], rows: [
        ['User ID', 'Name', 'Email', 'WhatsApp', 'City', 'Country', 'Account', 'Course ID', 'Course', 'Batch ID', 'Batch', 'Batch status', 'Enrollment', 'Enrolled at', 'Enrolled by', 'Expires', 'Last changed at', 'Last changed by', 'Billed', 'Paid', 'Currency', 'Fees', 'Last sign-in'],
        ...rows.map((r): Cell[] => [
          Number(r.user_id), r.name, r.email, r.phone, r.city, r.country,
          !r.active ? 'Disabled' : r.approval !== 'approved' ? 'Waiting approval' : 'Active',
          Number(r.course_id), r.course, `B-${r.batch_id}`, r.batch, BATCH[r.batch_status] ?? r.batch_status, state(r),
          pk(r.created_at), r.self ? 'Sign-up (self)' : r.by_name ?? '', r.expires_at ?? '', pk(r.changed_at), r.changed_by ?? '',
          r.billed === null ? '' : Number(r.billed), r.billed === null ? '' : Number(r.paid ?? 0), r.currency ?? '', fees(r), pk(r.last_in),
        ]),
      ] },
    ]);
    name = `enrollments-${today}`;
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
