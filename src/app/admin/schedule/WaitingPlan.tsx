'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, MessageCircle, Pencil, X } from 'lucide-react';
import { decideWhatsAppPlan } from '@/app/actions/schedule';
import type { Option, PlanRow } from '@/lib/scheduleCore';

const ACTION: Record<PlanRow['action'], string> = { create: 'New class', update: 'Change', cancel: 'Cancel', notice: 'Notice' };

function time12(when: string) {
  const d = new Date(`${when}:00+05:00`);
  if (Number.isNaN(d.getTime())) return when;
  return d.toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Karachi' });
}

/** The WhatsApp schedule still waiting for the admin's "yes": shown here too, with the same choice. */
export function WaitingPlan({ at, rows, accounts, choose }: { at: number; rows: PlanRow[]; accounts: Option[]; choose: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const usable = rows.some((r) => r.on);
  const decide = (ok: boolean) =>
    start(async () => {
      const r = await decideWhatsAppPlan(at, ok);
      setMsg({ ok: r.ok, text: r.ok ? r.text ?? 'Done.' : r.error ?? 'Could not do it.' });
      router.refresh();
    });

  return (
    <section className="card border-amber-300 p-5 dark:border-amber-700 xl:col-span-2">
      <h2 className="flex items-center gap-2 font-bold tracking-tight">
        <MessageCircle size={18} className="text-green-600" /> Waiting for your OK (from WhatsApp)
      </h2>
      <p className="mt-1 text-sm text-muted">Nothing is created until you say yes, here or on WhatsApp.</p>
      <ol className="mt-4 divide-y divide-line rounded-xl border border-line">
        {rows.map((r, i) => (
          <li key={r.key} className={`flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3 text-sm ${r.on ? '' : 'opacity-50 line-through'}`}>
            <span className="w-5 font-semibold text-muted">{i + 1}.</span>
            <span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-dark">{ACTION[r.action]}</span>
            <span className="min-w-0 flex-1 font-semibold">{r.batchLabel || r.heading}{r.topic ? ` · ${r.topic}` : ''}</span>
            {r.when && <span className="text-muted">{time12(r.when)}</span>}
            {r.action === 'create' && <span className="text-xs text-muted">Zoom: {accounts.find((a) => a.id === r.account)?.label ?? 'Main'}</span>}
          </li>
        ))}
      </ol>
      {!usable && <p className="mt-3 text-sm text-amber-700">Nothing in this message can be created (no class or batch was found). Drop it and send the schedule again.</p>}
      {choose && <p className="mt-3 text-sm text-amber-700">First choose the classes on WhatsApp (for example: only 1, 1 and 2, or both).</p>}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" disabled={pending || choose || !usable} onClick={() => decide(true)} className="btn-primary disabled:opacity-50">
          <Check size={16} /> Yes, create it
        </button>
        <button type="button" disabled={pending || choose || !usable} onClick={() => window.dispatchEvent(new CustomEvent('wa-plan-edit', { detail: at }))} className="btn-ghost">
          <Pencil size={16} /> Change time, Zoom or name
        </button>
        <button type="button" disabled={pending} onClick={() => decide(false)} className="btn-ghost">
          <X size={16} /> Drop it
        </button>
        {msg && <span role="status" className={`text-sm font-semibold ${msg.ok ? 'text-green-700' : 'text-red-600'}`}>{msg.text}</span>}
      </div>
    </section>
  );
}
