import { getCurrentUser } from '@/lib/auth';
import { audit } from '@/lib/db';
import { listLors } from '@/lib/lor';
import { hit, tooMany } from '@/lib/rateLimit';
import { makeXlsx, type Cell } from '@/lib/xlsx';
import { BADGE } from '../badge';
import { readFilter } from '../filter';

const pk = (d: string | null) => (d ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Karachi' }).format(new Date(d)) : '');
const LETTER = { none: 'Not made', ready: 'Ready, not downloaded', downloaded: 'Downloaded' };

/** The LoR requests on the page (same search and filters) as Excel. Admins only, limited and audited: it holds contact details. */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== 'admin') return new Response('Not found', { status: 404 });
  const v = await hit('billingExport', user.id);
  if (!v.ok) return tooMany(v.retryAfter);
  const sp = new URL(req.url).searchParams;
  const f = readFilter((k) => sp.get(k));
  const rows = await listLors(f, 10000);
  const bytes = makeXlsx([{ name: 'LoR requests', bold: [0], freeze: true, widths: [20, 26, 32, 18, 30, 20, 14, 14, 10, 20, 20, 20, 22, 22], rows: [
    ['Reference', 'Name', 'Email', 'WhatsApp', 'Course', 'Batch', 'Status', 'Dispute', 'Copy', 'Sent', 'Viva', 'Decided', 'Letter', 'Coordinator'],
    ...rows.map((r): Cell[] => [r.ref, r.name, r.email, r.phone, r.course, r.batch, BADGE[r.status][0], r.disputeOpen ? 'Waiting' : '', r.copy === 'hard' ? 'Printed' : 'Soft', pk(r.createdAt), pk(r.vivaAt), pk(r.decidedAt), r.status === 'approved' ? LETTER[r.letter] : '', r.handler ?? '']),
  ] }]);
  await audit(user.id, 'export', 'lor_request', null, { show: f.show, by: f.by, month: f.month, searched: !!f.q, rows: rows.length });
  return new Response(bytes as unknown as BodyInit, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="al-midrar-lor${f.month ? `-${f.month}` : ''}.xlsx"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
