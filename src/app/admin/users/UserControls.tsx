'use client';

import { PhoneInput } from '@/components/PhoneInput';
import { useState, useTransition } from 'react';
import { useKeepForm } from '@/components/useKeepForm';
import { PhoneNote, usePhoneCheck } from '@/components/usePhoneCheck';
import { useRouter } from 'next/navigation';
import { RotateCcw, Search, Trash2 } from 'lucide-react';
import { removeRow } from '@/lib/removeRow';
import { createUser, setUserActive, setUserDeleted } from '@/app/actions/users';
import { FormError } from '@/components/forms';

export function AddUserForm() {
  const { state, onSubmit, pending } = useKeepForm(createUser);
  const phone = usePhoneCheck(state);
  return (
    <form onSubmit={onSubmit} className="space-y-3" key={state?.created}>
      <div>
        <label className="label" htmlFor="name">Full name</label>
        <input id="name" name="name" required className="input" />
      </div>
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input id="email" name="email" type="email" required className="input" />
      </div>
      <div>
        <label className="label" htmlFor="phone">Phone</label>
        <PhoneInput id="phone" label="Phone" check={phone.props} />
        <PhoneNote message={phone.message} />
      </div>
      <div>
        <label className="label" htmlFor="role">Role</label>
        <select id="role" name="role" defaultValue="student" className="input">
          <option value="student">Student</option>
          <option value="trainer">Trainer</option>
          <option value="admin">Admin</option>
        </select>
      </div>
      <div>
        <label className="label" htmlFor="password">Password</label>
        <input id="password" name="password" type="text" required className="input" autoComplete="off" />
        <p className="mt-1 text-xs text-muted">8+ characters with letters and numbers. Share it with the user.</p>
      </div>
      <FormError message={phone.isPhoneError ? '' : state?.error} />
      {state?.created && <p className="rounded-xl bg-green-50 px-3 py-2 text-sm text-green-700">{state.created}</p>}
      <button className="btn-primary w-full" disabled={pending}>{pending ? 'Please wait…' : 'Add user'}</button>
    </form>
  );
}

export function ActiveToggle({ id, active, self }: { id: number; active: boolean; self: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  return (
    <div className="flex items-center gap-2">
      <span className={`rounded-full px-2 py-0.5 text-[12px] font-semibold ${active ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-600'}`}>
        {active ? 'Active' : 'Disabled'}
      </span>
      {!self && (
        <button
          disabled={pending}
          onClick={() => {
            if (active && !confirm('Disable this account? The user will be signed out.')) return;
            start(async () => {
              const r = await setUserActive(id, !active);
              setError(r.ok ? '' : r.error || 'Failed');
            });
          }}
          className="text-xs text-muted underline-offset-2 hover:text-brand-dark hover:underline"
        >
          {active ? 'Disable' : 'Enable'}
        </button>
      )}
      {error && <span className="text-xs text-red-600">{error}</span>}
    </div>
  );
}

/** Admins only (the server checks again). In the list the row falls away; on the profile (`big`) the page turns to "Deleted". */
export function DeleteUser({ id, name, role, deleted, big = false }: { id: number; name: string; role: string; deleted: boolean; big?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const look = big ? 'min-h-11 px-4 text-sm border border-line' : 'h-9 justify-center px-2.5 text-xs';
  const keeps = role === 'student' ? 'Their certificates, results and invoices are kept.' : role === 'trainer' ? 'Their classes and courses are kept.' : 'What they did stays in the log.';
  return (
    <>
      <button
        type="button"
        disabled={pending}
        aria-label={`${deleted ? 'Restore' : 'Delete'} ${name}`}
        title={deleted ? 'Restore' : 'Delete'}
        onClick={(e) => {
          const at = e.currentTarget;
          start(async () => {
            const r = deleted
              ? await setUserDeleted(id, false)
              : await removeRow(at, { title: `Delete ${name}?`, text: `They are signed out now and cannot sign in again. ${keeps} You can bring the account back from the Deleted list.` }, () => setUserDeleted(id, true));
            setError(r.ok ? '' : r.error);
            if (r.ok) router.refresh();
          });
        }}
        className={`inline-flex items-center gap-1.5 rounded-lg font-semibold transition disabled:opacity-50 ${look} ${deleted ? 'text-brand-dark hover:bg-brand-soft' : 'text-red-600 hover:bg-red-50'}`}
      >
        {deleted ? <RotateCcw size={14} /> : <Trash2 size={15} />} {deleted ? 'Restore' : big && 'Delete'}
      </button>
      {error && <span role="alert" className="text-xs text-red-600">{error}</span>}
    </>
  );
}

const ROLES = [
  ['', 'All'],
  ['student', 'Students'],
  ['trainer', 'Trainers'],
  ['admin', 'Admins'],
  ['disabled', 'Disabled'],
  ['deleted', 'Deleted'],
];

export function UsersFilter({ q, role, app = false }: { q: string; role: string; app?: boolean }) {
  const router = useRouter();
  const [text, setText] = useState(q);
  const go = (next: { q?: string; role?: string }) => {
    const p = new URLSearchParams();
    const nq = next.q ?? text;
    const nr = next.role ?? role;
    if (nq) p.set('q', nq);
    if (nr) p.set('role', nr);
    router.push(`/admin/users${p.size ? `?${p}` : ''}`);
  };
  if (app)
    return (
      <>
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            go({ q: text.trim() });
          }}
          className="flex min-h-12 items-center gap-2.5 rounded-2xl border border-line bg-surface px-4 text-muted focus-within:border-brand"
        >
          <Search size={18} className="shrink-0" />
          <input type="search" enterKeyHint="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Name, ID, email or phone" aria-label="Find a user" className="min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-muted" />
        </form>
        <div className="ap-chips !mt-3">
          {ROLES.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={role === value} onClick={() => go({ role: value })}>{label}</button>
          ))}
        </div>
      </>
    );
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && go({ q: text })}
        placeholder="Search by id, name, email or phone"
        className="input max-w-xs py-1.5"
      />
      {ROLES.map(([value, label]) => (
        <button
          key={value}
          onClick={() => go({ role: value })}
          className={`rounded-full px-3 py-1 text-xs font-semibold ${role === value ? 'bg-brand text-white' : 'bg-paper text-muted hover:text-ink'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
