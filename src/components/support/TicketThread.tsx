import { SERVICE_LABEL, when, type TicketDetail } from '@/lib/tickets';
import { ReplyBox, StatusButton } from './TicketActions';

/** One ticket: facts on top, the conversation, then the reply box. */
export function TicketThread({ t, staff }: { t: TicketDetail; staff: boolean }) {
  const open = t.status === 'open';
  return (
    <div className={`${staff ? '' : 'chat '}mt-4 grid gap-5 lg:grid-cols-[1fr_280px]`}>
      <div>
        <ol className="space-y-4">
          {t.messages.map((m) => (
            <li key={m.id} className={`flex ${m.mine ? 'justify-end' : ''}`}>
              <div className={`max-w-[85%] rounded-2xl px-4 py-3 ${m.mine ? 'rounded-br-md bg-brand text-white' : m.staff ? 'rounded-bl-md border border-brand/30 bg-brand-soft' : 'rounded-bl-md bg-paper'}`}>
                <p className={`text-xs font-semibold ${m.mine ? 'opacity-75' : 'text-muted'}`}>
                  {m.author}{m.staff && !m.mine ? ' · Al Midrar' : ''} · {when(m.at)}
                </p>
                <p dir="auto" className="mt-1 whitespace-pre-wrap break-words text-sm">{m.body}</p>
              </div>
            </li>
          ))}
        </ol>
        {open || staff ? (
          <ReplyBox id={t.id} />
        ) : (
          <p className="mt-6 rounded-xl bg-paper px-4 py-3 text-sm text-muted">This ticket is closed. If you still need help, open a new ticket.</p>
        )}
      </div>
      <aside className="card h-fit space-y-3 p-5 text-sm">
        <Fact k="Status">
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold uppercase ${open ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>{open ? 'Open' : 'Closed'}</span>
        </Fact>
        <Fact k="Service">{SERVICE_LABEL[t.service]}</Fact>
        {staff && <Fact k="Student">{t.student}<br /><span className="text-xs text-muted">{t.email}</span></Fact>}
        <Fact k="Opened">{when(t.createdAt)}</Fact>
        {!open && t.closedAt && <Fact k="Closed">{t.closedBy} · {when(t.closedAt)}</Fact>}
        <div className="pt-2">
          {open ? <StatusButton id={t.id} to="closed" /> : staff ? <StatusButton id={t.id} to="open" /> : null}
        </div>
      </aside>
    </div>
  );
}

function Fact({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{k}</p>
      <div className="mt-0.5">{children}</div>
    </div>
  );
}
