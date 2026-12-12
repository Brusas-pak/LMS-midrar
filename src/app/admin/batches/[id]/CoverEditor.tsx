'use client';

import { useState, useTransition } from 'react';
import { setBatchCover } from '@/app/actions/courses';
import { ImageUpload } from '@/components/ImageUpload';

/** Batch cover picture: saved as soon as it is chosen or removed. */
export function CoverEditor({ batchId, coverKey, canEdit }: { batchId: number; coverKey: string | null; canEdit: boolean }) {
  const [key, setKey] = useState(coverKey);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState('');
  return (
    <div>
      <ImageUpload
        value={key}
        disabled={!canEdit || pending}
        onChange={(k) =>
          start(async () => {
            const r = await setBatchCover(batchId, k);
            if (r.ok) {
              setKey(k);
              setMsg(k ? 'Cover saved.' : 'Cover removed. A pattern is shown instead.');
            } else setMsg(r.error);
          })
        }
      />
      <p className="mt-1 text-xs text-muted">{msg || 'Shown on student course cards and the coming-soon slider. Wide pictures look best (2:1).'}</p>
    </div>
  );
}
