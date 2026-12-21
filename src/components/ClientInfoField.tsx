'use client';

import { useEffect, useRef } from 'react';

const read = () => {
  const n = navigator as Navigator & { deviceMemory?: number; connection?: { effectiveType?: string } };
  return JSON.stringify({
    screen: `${screen.width}x${screen.height}@${Math.round(devicePixelRatio * 100) / 100}`,
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    lang: navigator.language,
    cores: n.hardwareConcurrency ? String(n.hardwareConcurrency) : '',
    memory: n.deviceMemory ? `${n.deviceMemory} GB` : '',
    touch: navigator.maxTouchPoints > 0 ? `yes (${navigator.maxTouchPoints})` : 'no',
    conn: n.connection?.effectiveType ?? '',
  });
};

/**
 * Adds to the sign-in form, at the moment it is sent: screen size, time zone, language, processor cores,
 * memory, touch and network type. Only these plain values, nothing that tracks the person on other
 * sites. Added on every send (the form clears itself after a wrong password). The server keeps them as
 * "reported by the browser".
 */
export function ClientInfoField() {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    const add = (e: FormDataEvent) => e.formData.set('client', read());
    form.addEventListener('formdata', add);
    return () => form.removeEventListener('formdata', add);
  }, []);
  return <input ref={ref} type="hidden" name="client" defaultValue="" />;
}
