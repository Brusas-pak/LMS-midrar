'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function VerifyForm() {
  const router = useRouter();
  const [code, setCode] = useState('');
  return (
    <form
      className="mt-5 flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const c = code.trim().toUpperCase().slice(0, 20);
        if (c) router.push(`/verify/${encodeURIComponent(c)}`);
      }}
    >
      <input
        className="input font-mono uppercase"
        aria-label="Certificate code"
        placeholder="AM-XXXX-XXXX"
        maxLength={20}
        autoComplete="off"
        spellCheck={false}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        required
      />
      <button className="btn-primary shrink-0">Check</button>
    </form>
  );
}
