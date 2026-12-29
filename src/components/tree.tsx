'use client';

import { useState, useTransition, type MouseEvent, type ReactNode } from 'react';
import { Check, Pencil, Plus, Archive, X } from 'lucide-react';
import { addNode, archiveNode, renameNode, type ActionResult, type Level } from '@/app/actions/courses';
import { removeRow } from '@/lib/removeRow';

const LABEL: Record<Level, string> = {
  qualification: 'qualification',
  course: 'course',
  batch: 'batch',
  subject: 'subject',
  section: 'section',
};

function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const run = (fn: () => Promise<ActionResult>, onOk?: () => void) =>
    start(async () => {
      setError('');
      const r = await fn();
      if (r.ok) onOk?.();
      else setError(r.error);
    });
  return { pending, error, run };
}

/** "+ Add …" link that turns into a small title box. */
export function InlineAdd({ kind, parentId, className = '' }: { kind: Level; parentId: number | null; className?: string }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const { pending, error, run } = useAction();

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className={`flex items-center gap-1 text-sm text-muted hover:text-brand-dark ${className}`}>
        <Plus size={15} /> Add {LABEL[kind]}
      </button>
    );
  }
  const submit = () =>
    run(() => addNode(kind, parentId, title), () => {
      setTitle('');
      setOpen(false);
    });
  return (
    <div className={className}>
      <div className="flex items-center gap-1">
        <input
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit();
            if (e.key === 'Escape') setOpen(false);
          }}
          placeholder={`New ${LABEL[kind]} title`}
          className="input py-1.5"
          disabled={pending}
        />
        <IconBtn label="Save" onClick={submit} disabled={pending}><Check size={16} /></IconBtn>
        <IconBtn label="Cancel" onClick={() => setOpen(false)}><X size={16} /></IconBtn>
      </div>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

/** Title with rename and archive buttons (shown on hover). */
export function EditableTitle({
  kind,
  id,
  title,
  canEdit,
  className = '',
  children,
}: {
  kind: Level;
  id: number;
  title: string;
  canEdit: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(title);
  const { pending, error, run } = useAction();

  if (editing) {
    const save = () => run(() => renameNode(kind, id, value), () => setEditing(false));
    return (
      <div className="w-full">
        <div className="flex items-center gap-1">
          <input
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') save();
              if (e.key === 'Escape') {
                setValue(title);
                setEditing(false);
              }
            }}
            className="input py-1.5"
            disabled={pending}
          />
          <IconBtn label="Save" onClick={save} disabled={pending}><Check size={16} /></IconBtn>
          <IconBtn label="Cancel" onClick={() => { setValue(title); setEditing(false); }}><X size={16} /></IconBtn>
        </div>
        {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      </div>
    );
  }

  return (
    <div className={`group flex min-w-0 flex-1 items-center gap-2 ${className}`}>
      <div className="min-w-0 flex-1">{children ?? <span className="truncate">{title}</span>}</div>
      {canEdit && (
        <span className="tree-acts flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
          <IconBtn label={`Rename ${LABEL[kind]}`} onClick={() => setEditing(true)}><Pencil size={14} /></IconBtn>
          <IconBtn
            label={`Archive ${LABEL[kind]}`}
            onClick={(e) => {
              const at = e.currentTarget;
              run(() => removeRow(at, { title: `Archive “${title}”?`, text: `This ${LABEL[kind]} and everything in it is hidden from students. Nothing is deleted.`, word: 'Archive' }, () => archiveNode(kind, id)));
            }}
            disabled={pending}
          >
            <Archive size={14} />
          </IconBtn>
        </span>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}

export function IconBtn({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: (e: MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        onClick(e);
      }}
      disabled={disabled}
      className="rounded-lg p-1.5 text-muted hover:bg-paper hover:text-brand-dark disabled:opacity-40"
    >
      {children}
    </button>
  );
}
