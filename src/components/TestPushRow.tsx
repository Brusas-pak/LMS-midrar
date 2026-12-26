'use client';

import { useState, useTransition } from 'react';
import { BellRing } from 'lucide-react';
import { testAppPush } from '@/app/actions/push';

/** App Profile menu: sends a notification to this account's phones, to check they arrive. */
export function TestPushRow() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState('');
  return (
    <button
      type="button"
      disabled={pending}
      className="ap-row"
      onClick={() =>
        start(async () => {
          const r = await testAppPush();
          setMsg(r.ok ? 'Sent. It should arrive in a few seconds.' : r.error ?? 'Could not send.');
        })
      }
    >
      <span className="ap-ic bg-paper text-ink"><BellRing size={20} /></span>
      <span className="ap-text">
        <b>Notifications</b>
        <small role="status" className="!whitespace-normal">{pending ? 'Sending…' : msg || 'Send a test to this phone'}</small>
      </span>
    </button>
  );
}
