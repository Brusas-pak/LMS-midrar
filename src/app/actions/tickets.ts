'use server';

import { after } from 'next/server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { audit, query, queryOne } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { hit, waitText } from '@/lib/rateLimit';
import { notifyOnce } from '@/lib/push';
import { tellStudents } from '@/lib/studentUpdates';
import { mailTicket } from '@/lib/ticketMail';

export type TicketState = { error?: string } | undefined;
const SERVICES = ['billing', 'academic', 'technical'] as const;

/** A student opens a ticket with its first message. */
export async function createTicket(_prev: TicketState, form: FormData): Promise<TicketState> {
  const user = await requireUser('student');
  const service = String(form.get('service') || '');
  const subject = String(form.get('subject') || '').trim().replace(/\s+/g, ' ').slice(0, 150);
  const body = String(form.get('body') || '').trim().slice(0, 4000);
  if (!SERVICES.includes(service as (typeof SERVICES)[number])) return { error: 'Choose what the ticket is about.' };
  if (subject.length < 3) return { error: 'Write a short subject.' };
  if (!body) return { error: 'Describe the problem.' };
  const v = await hit('ticketNew', user.id);
  if (!v.ok) return { error: waitText(v.retryAfter) };
  const t = await queryOne<{ id: string }>(
    'INSERT INTO tickets (user_id, service, subject, last_by) VALUES ($1, $2, $3, $1) RETURNING id',
    [user.id, service, subject]
  );
  await query('INSERT INTO ticket_messages (ticket_id, user_id, body) VALUES ($1, $2, $3)', [t!.id, user.id, body]);
  await audit(user.id, 'create', 'ticket', Number(t!.id), { service });
  // Emails go out after the answer to the browser, so nobody waits for the mail server.
  after(() => mailTicket(Number(t!.id), 'opened'));
  revalidatePath('/admin/support');
  redirect(`/dashboard/support/${t!.id}`);
}

/** The ticket's owner or an admin; null otherwise. */
async function ticketFor(id: number) {
  const user = await requireUser();
  const t = await queryOne<{ user_id: string; status: string; subject: string }>('SELECT user_id, status, subject FROM tickets WHERE id = $1', [id]);
  if (!t) return null;
  const staff = user.role === 'admin';
  if (!staff && Number(t.user_id) !== user.id) return null;
  return { user, staff, status: t.status, owner: Number(t.user_id), subject: t.subject };
}

export async function replyTicket(_prev: TicketState, form: FormData): Promise<TicketState> {
  const id = Number(form.get('id'));
  const body = String(form.get('body') || '').trim().slice(0, 4000);
  if (!body) return { error: 'Write a reply first.' };
  const ctx = await ticketFor(id);
  if (!ctx) return { error: 'Ticket not found.' };
  if (ctx.status === 'closed' && !ctx.staff) return { error: 'This ticket is closed. Open a new one if you still need help.' };
  const v = await hit('ticketReply', ctx.user.id);
  if (!v.ok) return { error: waitText(v.retryAfter) };
  await query('INSERT INTO ticket_messages (ticket_id, user_id, body) VALUES ($1, $2, $3)', [id, ctx.user.id, body]);
  // A staff reply on a closed ticket reopens it.
  const now = await queryOne<{ at: string }>(
    `UPDATE tickets SET last_by = $2, last_at = now(), status = 'open', closed_by = NULL, closed_at = NULL WHERE id = $1 RETURNING floor(extract(epoch FROM last_at))::bigint AS at`,
    [id, ctx.user.id]
  );
  await audit(ctx.user.id, 'reply', 'ticket', id, {});
  // The dashboard has its own "The office answered you"; same key as the background reminder, so it comes once.
  if (ctx.staff) await notifyOnce([ctx.owner], `ticket-${id}-${now!.at}`, { title: 'The office answered you', body: ctx.subject, url: `/dashboard/support/${id}`, tag: `ticket-${id}` }, true);
  if (ctx.staff) after(() => mailTicket(id, 'answered'));
  revalidatePath(`/dashboard/support/${id}`);
  revalidatePath(`/admin/support/${id}`);
  revalidatePath('/admin/support');
  return undefined;
}

/** Close (owner or admin) or reopen (admin). */
export async function setTicketStatus(id: number, status: 'open' | 'closed'): Promise<TicketState> {
  const ctx = await ticketFor(id);
  if (!ctx) return { error: 'Ticket not found.' };
  if (status === 'open' && !ctx.staff) return { error: 'Open a new ticket instead.' };
  const now = await queryOne<{ at: string }>(
    status === 'closed'
      ? `UPDATE tickets SET status = 'closed', closed_by = $2, closed_at = now(), last_by = $2, last_at = now() WHERE id = $1 RETURNING floor(extract(epoch FROM last_at))::bigint AS at`
      : `UPDATE tickets SET status = 'open', closed_by = NULL, closed_at = NULL, last_by = $2, last_at = now() WHERE id = $1 RETURNING floor(extract(epoch FROM last_at))::bigint AS at`,
    [id, ctx.user.id]
  );
  await audit(ctx.user.id, status === 'closed' ? 'close' : 'reopen', 'ticket', id, {});
  // Closed by the office or by the student: the email is their record of it. A second press on Close sends nothing.
  if (status !== ctx.status) after(() => mailTicket(id, status === 'closed' ? 'closed' : 'reopened'));
  if (ctx.staff && status !== ctx.status) {
    if (status === 'closed') await tellStudents([ctx.owner], { about: `ticket-${id}`, cat: 'help', title: 'Your ticket is closed', body: ctx.subject, url: `/dashboard/support/${id}` });
    // Reopened: the dashboard shows it as an answer from the office, and the phone gets that same line.
    else await notifyOnce([ctx.owner], `ticket-${id}-${now!.at}`, { title: 'Your ticket is open again', body: ctx.subject, url: `/dashboard/support/${id}`, tag: `ticket-${id}` }, true);
  }
  revalidatePath(`/dashboard/support/${id}`);
  revalidatePath(`/admin/support/${id}`);
  revalidatePath('/admin/support');
  return undefined;
}
