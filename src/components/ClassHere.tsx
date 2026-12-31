'use client';

import type { ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { backToClass, endsClass, leaveClass, useClassDock } from '@/lib/classDock';

/**
 * Wherever a class can be joined: while this person is already in it, "Join" becomes "You are in the class" with the
 * way back and a Leave button. `title` makes it a card of its own, in place of a card that is one big link.
 */
export function ClassHere({ id, title, className = '', children }: { id: number | string; title?: string; className?: string; children: ReactNode }) {
  const dock = useClassDock();
  const { open, phase, leaving } = dock;
  const router = useRouter();
  if (open?.id !== Number(id)) return children;
  return (
    <div className={`class-here ${title ? 'card' : ''} ${className}`} role="status">
      <span className="flex min-w-0 flex-1 items-center gap-2.5">
        <span className="live-dot shrink-0" />
        <span className="min-w-0">
          <b>{leaving ? 'Leaving the class…' : phase === 'in' ? 'You are in the class' : 'Opening the class…'}</b>
          {title && <small dir="auto">{title}</small>}
        </span>
      </span>
      <span className="flex gap-2">
        <button type="button" className="go" onClick={() => backToClass() || router.push(open.href)}>Go to class</button>
        <button type="button" className="leave" disabled={leaving} onClick={leaveClass}><LogOut size={15} /> {endsClass(dock) ? 'End' : 'Leave'}</button>
      </span>
    </div>
  );
}
