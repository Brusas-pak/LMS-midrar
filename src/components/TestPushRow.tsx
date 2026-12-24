'use client';

import { useState, useTransition } from 'react';
import { BellRing } from 'lucide-react';
import { testAppPush } from '@/app/actions/push';

/** App Profile menu: sends a notification to this account's phones, to check they arrive. */
export function TestPushRow({ className }: { className: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState('');
  return (
    <button
      type="button"
      disabled={pending}
      className={`${className} w-full text-left`}
      onClick={() =>
        start(async () => {
          const r = await testAppPush();
          setMsg(r.ok ? 'Sent. It should arrive in a few seconds.' : r.error ?? 'Could not send.');
        })
      }
    >
      <BellRing size={19} className="shrink-0 text-brand" />
      <span className="flex-1">
        {pending ? 'Sending…' : 'Send a test notification'}
        {msg && <span role="status" className="block text-xs font-normal text-muted">{msg}</span>}
      </span>
    </button>
  );
}
