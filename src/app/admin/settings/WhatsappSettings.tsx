'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { makeWhatsappCode, unlinkWhatsapp } from '@/app/actions/whatsappAdmin';

export function WhatsappSettings({ ready, linked, by }: { ready: boolean; linked: boolean; by: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState('');
  return (
    <div className="space-y-3 text-sm">
      {!ready ? (
        <p className="rounded-xl bg-red-50 px-3 py-2 text-red-700">Not set up on the server yet.</p>
      ) : linked ? (
        <p className="rounded-xl bg-emerald-50 px-3 py-2 font-semibold text-emerald-700">✓ Connected to your WhatsApp · works as {by}</p>
      ) : (
        <p className="rounded-xl bg-paper px-3 py-2 text-muted">Not connected to your WhatsApp yet.</p>
      )}
      {code ? (
        <p className="rounded-xl border border-line p-3">
          Send this code in the assistant&apos;s WhatsApp chat (within 15 minutes): <b className="font-mono text-lg tracking-widest">{code}</b>
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn-primary"
          disabled={pending || !ready}
          onClick={() => start(async () => {
            setMsg('');
            const r = await makeWhatsappCode();
            if (r.ok) setCode(r.code);
            else setMsg(r.error);
          })}
        >
          {linked ? 'Connect again' : 'Connect my WhatsApp'}
        </button>
        {linked && (
          <button
            type="button"
            className="btn border border-line"
            disabled={pending}
            onClick={() => start(async () => { await unlinkWhatsapp(); setCode(''); router.refresh(); })}
          >
            Disconnect
          </button>
        )}
      </div>
      {msg && <p className="text-red-600">{msg}</p>}
    </div>
  );
}
