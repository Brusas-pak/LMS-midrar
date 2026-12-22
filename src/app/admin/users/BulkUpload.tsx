'use client';

import { useState, useSyncExternalStore } from 'react';
import { FileSpreadsheet, Upload, X } from 'lucide-react';
import { makeXlsx, type Cell } from '@/lib/xlsx';
import { readCsv, readXlsx } from '@/lib/xlsxRead';
import { BULK_COLUMNS, parseBulk, type BulkIssue, type BulkRow } from '@/lib/bulkUsers';
import { HoverDetails } from '@/components/HoverDetails';
import { importBulk, type BulkResult } from '@/app/actions/bulkUsers';

const CHUNK = 100;
const MAX_FILE = 5 * 1024 * 1024;

function save(bytes: Uint8Array, name: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function template() {
  const head = BULK_COLUMNS.map((c) => (c.need ? `${c.head} *` : c.head));
  save(
    makeXlsx([
      {
        name: 'Users',
        bold: [0],
        freeze: true,
        widths: [26, 32, 20, 14, 14, 10, 12, 16],
        rows: [head, BULK_COLUMNS.map((c) => c.example), ['Fatima Noor', 'fatima.noor@example.com', '+92 321 7654321', 'Karachi', 'Pakistan', 'student', 'B-139', '']],
      },
      {
        name: 'How to fill',
        bold: [0, 2],
        widths: [20, 12, 90],
        rows: [
          ['Bulk upload of users: one row per person on the "Users" sheet. Delete the two example rows before uploading.'],
          [],
          ['Column', 'Required', 'What it accepts'],
          ...BULK_COLUMNS.map((c): Cell[] => [c.head, c.need ? 'Yes' : 'No', c.help]),
          [],
          ['Limits', '', 'Up to 5,000 rows per file and 5 MB. The page sends them 100 at a time, so a big file just takes a little longer.'],
          ['Safety', '', 'Nobody becomes an admin by upload. Existing accounts are never changed: they are only added to the batch you name.'],
          ['After upload', '', 'Download the result sheet: every row says created, added to a batch, skipped or what to fix.'],
        ],
      },
    ]),
    'al-midrar-users-template.xlsx'
  );
}

// The button sits in the page header under Export; the panel opens below the header. One small shared flag links them.
let bulkOpen = false;
const listeners = new Set<() => void>();
const setOpen = (v: boolean) => {
  bulkOpen = v;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const useBulkOpen = () => useSyncExternalStore(subscribe, () => bulkOpen, () => false);

export function BulkUploadButton() {
  const open = useBulkOpen();
  return (
    <button type="button" className="btn-ghost w-full justify-center text-sm" aria-expanded={open} onClick={() => setOpen(!open)}>
      <Upload size={15} /> Bulk upload users
    </button>
  );
}

export function BulkUpload() {
  const open = useBulkOpen();
  const [file, setFile] = useState('');
  const [table, setTable] = useState<string[][] | null>(null);
  const [rows, setRows] = useState<BulkRow[]>([]);
  const [issues, setIssues] = useState<BulkIssue[]>([]);
  const [error, setError] = useState('');
  const [done, setDone] = useState(0);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<BulkResult[] | null>(null);

  const reset = () => {
    setTable(null);
    setRows([]);
    setIssues([]);
    setError('');
    setDone(0);
    setResults(null);
  };

  async function pick(f: File | undefined) {
    reset();
    if (!f) return;
    setFile(f.name);
    if (f.size > MAX_FILE) return setError('The file is larger than 5 MB.');
    try {
      const t = /\.csv$/i.test(f.name) ? readCsv(await f.text()) : readXlsx(new Uint8Array(await f.arrayBuffer()));
      const p = parseBulk(t);
      if (p.error) return setError(p.error);
      setTable(t);
      setRows(p.rows);
      setIssues(p.issues);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'This file could not be read. Use the template (.xlsx) or a .csv.');
    }
  }

  async function run() {
    if (!table) return;
    const h = table.findIndex((r) => r.some((c) => /full\s*name|^name$/i.test(c.replace('*', '').trim())));
    const header = table[Math.max(0, h)];
    const body = table.slice(Math.max(0, h) + 1);
    setBusy(true);
    const all: BulkResult[] = [];
    for (let i = 0; i < body.length; i += CHUNK) {
      // Line numbers stay those of the file: blank rows keep their place.
      const part = body.slice(i, i + CHUNK);
      const pad = Array.from({ length: Math.max(0, h) + i }, () => [] as string[]);
      const r = await importBulk([header, ...part]);
      if (!r.ok) {
        setError(r.error);
        break;
      }
      all.push(...r.results.map((x) => ({ ...x, line: x.line + pad.length })));
      setDone(Math.min(body.length, i + CHUNK));
    }
    setResults(all);
    setBusy(false);
  }

  const count = (s: BulkResult['status']) => results?.filter((r) => r.status === s).length ?? 0;

  if (!open) return null;

  const total = table ? Math.max(1, table.length) : 1;
  return (
    <section className="card mb-5 space-y-4 p-5">
      <div className="flex items-center gap-2">
        <h2 className="font-bold tracking-tight">Bulk upload users</h2>
        <button type="button" className="ml-auto text-muted hover:text-ink" aria-label="Close" onClick={() => { setOpen(false); reset(); }}><X size={18} /></button>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button type="button" className="btn-ghost text-sm" onClick={template}><FileSpreadsheet size={15} /> Download the Excel template</button>
        <span className="text-muted">Columns (hover for what each accepts):</span>
        {BULK_COLUMNS.map((c) => (
          <HoverDetails key={c.key} title={c.head} details={[{ label: 'Required', value: c.need ? 'Yes' : 'No' }, { label: 'Accepts', value: c.help }, ...(c.example ? [{ label: 'Example', value: c.example }] : [])]}>
            <span tabIndex={0} className={`cursor-help rounded-full border px-2 py-0.5 text-xs ${c.need ? 'border-brand text-brand-dark' : 'border-line text-muted'}`}>
              {c.head}{c.need ? ' *' : ''}
            </span>
          </HoverDetails>
        ))}
      </div>
      <label className="flex cursor-pointer flex-col items-center gap-1 rounded-2xl border-2 border-dashed border-line p-6 text-sm text-muted hover:border-brand">
        <Upload size={20} />
        <span>{file || 'Choose the filled template (.xlsx or .csv, up to 5 MB)'}</span>
        <input type="file" accept=".xlsx,.csv" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} disabled={busy} />
      </label>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {table && !results && (
        <div className="space-y-2 text-sm">
          <p><b>{rows.length}</b> rows ready{issues.length ? <>, <b className="text-red-600">{issues.length}</b> to fix (they will be skipped)</> : ''}.</p>
          {issues.length > 0 && (
            <ul className="max-h-40 overflow-auto rounded-xl bg-red-50 p-3 text-xs text-red-700">
              {issues.slice(0, 50).map((i) => <li key={i.line}>Row {i.line}: {i.problem}</li>)}
              {issues.length > 50 && <li>…and {issues.length - 50} more</li>}
            </ul>
          )}
          {busy && (
            <div className="h-2 overflow-hidden rounded-full bg-paper"><div className="h-full bg-brand transition-all" style={{ width: `${(done / total) * 100}%` }} /></div>
          )}
          <button type="button" className="btn-primary" disabled={busy || rows.length === 0} onClick={run}>
            {busy ? `Adding… ${done} of ${table.length - 1}` : `Add ${rows.length} users`}
          </button>
        </div>
      )}
      {results && (
        <div className="space-y-2 text-sm">
          <p>
            <b className="text-emerald-700">{count('created')}</b> created · <b>{count('enrolled')}</b> existing added to a batch · <b>{count('skipped')}</b> skipped · <b className="text-red-600">{count('error')}</b> not added
          </p>
          <button
            type="button"
            className="btn-ghost text-sm"
            onClick={() =>
              save(
                makeXlsx([{ name: 'Result', bold: [0], freeze: true, widths: [8, 34, 12, 60], rows: [['Row', 'Email', 'Result', 'Note'], ...results.map((r): Cell[] => [r.line, r.email, r.status, r.note])] }]),
                'bulk-upload-result.xlsx'
              )
            }
          >
            <FileSpreadsheet size={15} /> Download the result sheet
          </button>
        </div>
      )}
    </section>
  );
}
