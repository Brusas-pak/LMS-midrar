import 'server-only';
import { queryOne } from '@/lib/db';
import { emailButton, emailNote, emailPage, emailRows, emailSmall, greeting } from '@/lib/emailLayout';
import { esc, mailConfigured, sendMail } from '@/lib/mail';
import { siteUrl } from '@/lib/siteUrl';
import { SERVICE_LABEL, type Service } from '@/lib/tickets';

export type TicketMail = 'opened' | 'answered' | 'closed' | 'reopened';

/**
 * Tells the student by email about each step of their ticket. Only to the address in their own account, never to a
 * made-up one (mail_hold). A failed email never undoes the change: the ticket's page shows it too.
 */
export async function mailTicket(id: number, kind: TicketMail) {
  try {
    if (!mailConfigured()) return;
    const t = await queryOne<{ service: Service; subject: string; name: string; email: string; body: string | null }>(
      `SELECT t.service, t.subject, u.name, u.email,
              (SELECT m.body FROM ticket_messages m WHERE m.ticket_id = t.id AND (m.user_id = t.user_id) = ($2 = 'opened') ORDER BY m.id DESC LIMIT 1) AS body
         FROM tickets t JOIN users u ON u.id = t.user_id AND u.role = 'student' AND u.active AND NOT u.mail_hold AND u.deleted_at IS NULL WHERE t.id = $1`,
      [id, kind]
    );
    if (!t) return;
    const no = `T-${id}`;
    const [title, body] = {
      opened: ['We received your ticket', 'Your ticket has reached our office. We will answer you in the LMS, and you will get an email and a notification.'],
      answered: ['The office answered your ticket', 'There is an answer to your ticket. You can write back on its page.'],
      closed: ['Your ticket is closed', 'This ticket is now closed. If you still need help, please open a new ticket in the LMS.'],
      reopened: ['Your ticket is open again', 'Our office opened this ticket again. You can write to us on its page.'],
    }[kind];
    const said = (kind === 'opened' || kind === 'answered') && t.body ? t.body.slice(0, 600) + (t.body.length > 600 ? '…' : '') : '';
    const base = await siteUrl();
    const link = `${base}/dashboard/support/${id}`;
    const rows: [string, string][] = [['Ticket number', no], ['Subject', esc(t.subject)], ['About', esc(SERVICE_LABEL[t.service] ?? t.service)]];
    if (said) rows.push([kind === 'opened' ? 'You wrote' : 'The answer', esc(said).replace(/\r?\n/g, '<br/>')]);
    const html = emailPage(
      base,
      'Help and support',
      `${greeting(t.name)}
      <h2 style="margin:0 0 4px;font-size:18px;color:#5A1818;">${esc(title)}</h2>
      ${emailNote(esc(body), kind === 'answered' ? 'good' : 'info')}
      ${emailRows(rows)}
      ${emailButton(link, 'Open my ticket')}
      ${emailSmall('Please quote your ticket number when you contact us.')}`
    );
    const text = `Assalam u alaikum ${t.name},\n\n${body}\n\nTicket: ${no}\nSubject: ${t.subject}\n${said ? `\n${said}\n` : ''}\n${link}\n\nAl Midrar Institute`;
    await sendMail(t.email, `${title} [${no}]`, html, text);
  } catch (e) {
    console.error('ticket email failed', kind, e);
  }
}
