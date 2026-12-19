'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { syncRecordings } from '@/app/actions/zoomAdmin';

/** When staff open the overview, finished cloud recordings are picked up (only if auto-add is on). Shows nothing. */
export function RecordingsAutoSync() {
  const router = useRouter();
  useEffect(() => {
    const t = setTimeout(async () => {
      try {
        const r = await syncRecordings();
        if (r.ok && r.added) router.refresh();
      } catch {}
    }, 2000);
    return () => clearTimeout(t);
  }, [router]);
  return null;
}
