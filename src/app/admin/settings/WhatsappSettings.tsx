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
      <p>
        Key on the server: <b className={ready ? 'text-emerald-700' : 'text-red-600'}>{ready ? 'set' : 'not set'}</b> · Status:{' '}
        <b className={linked ? 'text-emerald-700' : 'text-muted'}>{linked ? `linked (acts as ${by})` : 'not linked'}</b>
      </p>
      {code ? (
        <p className="rounded-xl border border-line p-3">
          Send this code to your agent in WhatsApp within 15 minutes: <b className="font-mono text-lg tracking-widest">{code}</b>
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
          {linked ? 'Link again' : 'Make a link code'}
        </button>
        {linked && (
          <button
            type="button"
            className="btn border border-line"
            disabled={pending}
            onClick={() => start(async () => { await unlinkWhatsapp(); setCode(''); router.refresh(); })}
          >
            Unlink
          </button>
        )}
      </div>
      {msg && <p className="text-red-600">{msg}</p>}
    </div>
  );
}
