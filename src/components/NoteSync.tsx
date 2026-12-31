'use client';

import { useEffect } from 'react';
import { sendWaiting } from '@/lib/noteDraft';

/** On every student page: notes written without internet go to the server as soon as there is some. */
export function NoteSync({ me }: { me: number }) {
  useEffect(() => {
    const go = () => void sendWaiting(me);
    const t = setTimeout(go, 3000);
    window.addEventListener('online', go);
    return () => {
      clearTimeout(t);
      window.removeEventListener('online', go);
    };
  }, [me]);
  return null;
}
