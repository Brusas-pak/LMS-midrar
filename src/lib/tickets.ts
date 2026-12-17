import 'server-only';
import { query, queryOne } from '@/lib/db';

export const SERVICE_LABEL = { billing: 'Billing', academic: 'Academic and content', technical: 'Technical' } as const;
export type Service = keyof typeof SERVICE_LABEL;

export type TicketRow = {
  id: number; service: Service; subject: string; status: 'open' | 'closed'; student: string; lastBy: string; lastAt: string; createdAt: string; messages: number;
};

/** Tickets for one student (userId) or for staff (userId null), with the service and status filters. */
export async function listTickets(userId: number | null, service: string, status: string): Promise<TicketRow[]> {
  const rows = await query<{ id: string; service: Service; subject: string; status: 'open' | 'closed'; student: string; last_by: string | null; last_at: Date | string; created_at: Date | string; messages: string }>(
    `SELECT t.id, t.service, t.subject, t.status, u.name AS student, l.name AS last_by, t.last_at, t.created_at,
            (SELECT count(*) FROM ticket_messages m WHERE m.ticket_id = t.id) AS messages
       FROM tickets t JOIN users u ON u.id = t.user_id LEFT JOIN users l ON l.id = t.last_by
      WHERE ($1::bigint IS NULL OR t.user_id = $1)
        AND ($2 = '' OR t.service = $2) AND ($3 = '' OR t.status = $3)
      ORDER BY (t.status = 'open') DESC, t.last_at DESC LIMIT 300`,
    [userId, service in SERVICE_LABEL ? service : '', status === 'open' || status === 'closed' ? status : '']
  );
  return rows.map((r) => ({
    id: Number(r.id), service: r.service, subject: r.subject, status: r.status, student: r.student, lastBy: r.last_by ?? '',
    lastAt: new Date(r.last_at).toISOString(), createdAt: new Date(r.created_at).toISOString(), messages: Number(r.messages),
  }));
}

export type TicketDetail = {
  id: number; userId: number; service: Service; subject: string; status: 'open' | 'closed'; student: string; email: string; createdAt: string;
  closedBy: string; closedAt: string | null;
  messages: { id: number; author: string; staff: boolean; mine: boolean; body: string; at: string }[];
};

export async function ticketDetail(id: number, viewerId: number): Promise<TicketDetail | null> {
  const t = await queryOne<{ id: string; user_id: string; service: Service; subject: string; status: 'open' | 'closed'; student: string; email: string; created_at: Date | string; closed_by: string | null; closed_at: Date | string | null }>(
    `SELECT t.id, t.user_id, t.service, t.subject, t.status, u.name AS student, u.email, t.created_at, c.name AS closed_by, t.closed_at
       FROM tickets t JOIN users u ON u.id = t.user_id LEFT JOIN users c ON c.id = t.closed_by WHERE t.id = $1`,
    [id]
  );
  if (!t) return null;
  const msgs = await query<{ id: string; user_id: string; name: string; role: string; body: string; created_at: Date | string }>(
    `SELECT m.id, m.user_id, u.name, u.role, m.body, m.created_at FROM ticket_messages m JOIN users u ON u.id = m.user_id
      WHERE m.ticket_id = $1 ORDER BY m.id`,
    [id]
  );
  return {
    id: Number(t.id), userId: Number(t.user_id), service: t.service, subject: t.subject, status: t.status, student: t.student, email: t.email,
    createdAt: new Date(t.created_at).toISOString(), closedBy: t.closed_by ?? '', closedAt: t.closed_at ? new Date(t.closed_at).toISOString() : null,
    messages: msgs.map((m) => ({
      id: Number(m.id), author: m.name, staff: m.role !== 'student', mine: Number(m.user_id) === viewerId, body: m.body, at: new Date(m.created_at).toISOString(),
    })),
  };
}

export const when = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Karachi' }).format(new Date(iso));
