'use client';

import { useState } from 'react';
import { Download } from 'lucide-react';

const thisMonth = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit' }).format(new Date());

/** Excel downloads for any admin: all users, all enrollments, and the month's active students (for per-user billing). */
export function ExportMenu() {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(thisMonth);
  const link = (kind: string, label: string, hint: string) => (
    <a href={`/admin/users/export?kind=${kind}&month=${month}`} className="block rounded-xl px-3 py-2 hover:bg-paper" onClick={() => setOpen(false)}>
      <span className="block text-sm font-semibold">{label}</span>
      <span className="block text-xs text-muted">{hint}</span>
    </a>
  );
  return (
    <div className="relative">
      <button type="button" className="btn-ghost w-full justify-center text-sm" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <Download size={15} /> Export (Excel)
      </button>
      {open && (
        <div className="peek absolute right-0 z-20 mt-2 w-80 rounded-2xl border border-line bg-surface p-2 shadow-xl">
          <label className="flex items-center gap-2 px-3 py-2 text-sm">
            <span className="text-muted">Month</span>
            <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="input py-1" />
          </label>
          {link('active', 'Active students this month', 'For per-user billing: who signed in, joined a class, watched or took an exam')}
          {link('enrollments', 'Users’ enrollments', 'Every student in every batch, with dates and status')}
          {link('users', 'All users', 'Everyone with contact details, role, status and last sign-in')}
        </div>
      )}
    </div>
  );
}
