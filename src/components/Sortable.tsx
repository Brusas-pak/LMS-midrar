'use client';

import { Children, useRef, useState, useTransition, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { GripVertical } from 'lucide-react';
import { reorder, type ListKind } from '@/app/actions/arrange';

/**
 * Drag to put a list in order (mouse; on phones the arrow buttons stay). children are in the same order as ids.
 * The new order is saved on the server, which checks it is exactly the same items.
 */
export function Sortable({
  kind,
  parentId,
  ids,
  children,
  className = '',
  grip = true,
  disabled = false,
}: {
  kind: ListKind;
  parentId: number | null;
  ids: number[];
  children: ReactNode;
  className?: string;
  grip?: boolean;
  disabled?: boolean;
}) {
  const router = useRouter();
  const nodes = Children.toArray(children);
  const byId = new Map(ids.map((id, i) => [id, nodes[i]]));
  const key = ids.join(',');
  const [seen, setSeen] = useState(key);
  const [order, setOrder] = useState(ids);
  if (seen !== key) {
    setSeen(key);
    setOrder(ids);
  }
  const dragging = useRef<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [pending, start] = useTransition();

  const drop = (target: number) => {
    const from = dragging.current;
    dragging.current = null;
    setOver(null);
    if (from === null || from === target) return;
    const next = order.filter((x) => x !== from);
    const at = next.indexOf(target) + (order.indexOf(from) < order.indexOf(target) ? 1 : 0);
    next.splice(at, 0, from);
    setOrder(next);
    setError('');
    start(async () => {
      const r = await reorder(kind, parentId, next);
      if (!r.ok) {
        setOrder(ids);
        setError(r.error);
      }
      router.refresh();
    });
  };

  if (disabled) return <div className={className}>{children}</div>;
  // data-row: what falls away when its item is deleted (lib/removeRow).
  if (ids.length < 2) return <div className={className}>{ids.map((id) => <div key={id} data-row>{byId.get(id)}</div>)}</div>;

  return (
    <>
      <div className={`${className} ${pending ? 'opacity-70' : ''}`}>
        {order.map((id) => (
          <div
            key={id}
            data-row
            draggable
            onDragStart={(e) => {
              e.stopPropagation(); // a list inside a list drags only its own row
              if ((e.target as HTMLElement).closest?.('input, textarea, select')) return e.preventDefault();
              dragging.current = id;
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/plain', String(id));
            }}
            onDragOver={(e) => {
              if (dragging.current === null) return;
              e.preventDefault();
              e.stopPropagation();
              if (over !== id) setOver(id);
            }}
            onDragLeave={() => setOver((o) => (o === id ? null : o))}
            onDrop={(e) => {
              if (dragging.current === null) return;
              e.preventDefault();
              e.stopPropagation();
              drop(id);
            }}
            onDragEnd={() => {
              dragging.current = null;
              setOver(null);
            }}
            className={`group/drag relative rounded-xl transition ${over === id ? 'ring-2 ring-brand/60' : ''}`}
          >
            {grip && (
              <span
                aria-hidden
                title="Drag to move"
                className="absolute -left-3.5 top-3 hidden cursor-grab text-muted/60 group-hover/drag:block"
              >
                <GripVertical size={14} />
              </span>
            )}
            {byId.get(id)}
          </div>
        ))}
      </div>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </>
  );
}
