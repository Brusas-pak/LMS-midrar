'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Video } from 'lucide-react';
import { addZoomAccount, setRecordingAutoAdd, setZoomAccountActive, syncRecordings } from '@/app/actions/zoomAdmin';

type Row = { id: number; label: string; hint: string; active: boolean };

export function ZoomAccounts({ main, canAdd, rows }: { main: boolean; canAdd: boolean; rows: Row[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ label: '', accountId: '', clientId: '', secret: '' });
  const [msg, setMsg] = useState('');

  return (
    <div>
      <ul className="divide-y divide-line rounded-xl border border-line text-sm">
        <li className="flex items-center gap-3 px-3 py-2.5">
          <Video size={16} className="text-brand-dark" />
          <span className="flex-1 font-medium">Main account <span className="text-xs font-normal text-muted">(server settings)</span></span>
          <span className={`text-xs font-semibold ${main ? 'text-emerald-700' : 'text-red-600'}`}>{main ? 'Connected' : 'Not set'}</span>
        </li>
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-3 px-3 py-2.5">
            <Video size={16} className={r.active ? 'text-brand-dark' : 'text-muted'} />
            <span className="flex-1 font-medium">
              {r.label} <span className="text-xs font-normal text-muted">Client {r.hint}</span>
            </span>
            <label className="flex items-center gap-1.5 text-xs">
              <input
                type="checkbox"
                checked={r.active}
                disabled={pending}
                onChange={(e) => start(async () => { await setZoomAccountActive(r.id, e.target.checked); router.refresh(); })}
              />
              In use
            </label>
          </li>
        ))}
      </ul>

      {!canAdd ? (
        <p className="mt-3 text-xs text-muted">To add more accounts, the server needs a DATA_KEY setting first (it encrypts the keys).</p>
      ) : open ? (
        <form
          className="mt-4 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            setMsg('');
            start(async () => {
              const r = await addZoomAccount(f.label, f.accountId, f.clientId, f.secret);
              if (!r.ok) return setMsg(r.error);
              setF({ label: '', accountId: '', clientId: '', secret: '' });
              setOpen(false);
              router.refresh();
            });
          }}
        >
          <input className="input" placeholder='Name, e.g. "Office Zoom 2"' value={f.label} onChange={(e) => { const v = e.target.value; setF((p) => ({ ...p, label: v })); }} />
          <input className="input" placeholder="Account ID" autoComplete="off" value={f.accountId} onChange={(e) => { const v = e.target.value; setF((p) => ({ ...p, accountId: v })); }} />
          <input className="input" placeholder="Client ID" autoComplete="off" value={f.clientId} onChange={(e) => { const v = e.target.value; setF((p) => ({ ...p, clientId: v })); }} />
          <input className="input" type="password" placeholder="Client Secret" autoComplete="new-password" value={f.secret} onChange={(e) => { const v = e.target.value; setF((p) => ({ ...p, secret: v })); }} />
          <p className="text-xs text-muted">From a Server-to-Server OAuth app in that Zoom account (scopes: meeting:write:meeting:admin, meeting:read:meeting:admin, meeting:delete:meeting:admin, meeting:update:meeting:admin, cloud_recording:read:list_recording_files:admin, user:read:token:admin).</p>
          <div className="flex gap-2">
            <button className="btn-primary" disabled={pending}>{pending ? 'Checking with Zoom…' : 'Add account'}</button>
            <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
          </div>
          {msg && <p className="text-sm text-red-600">{msg}</p>}
        </form>
      ) : (
        <button type="button" className="btn-ghost mt-3" onClick={() => setOpen(true)}>
          <Plus size={16} /> Add a Zoom account
        </button>
      )}
    </div>
  );
}

export function RecordingSwitch({ on }: { on: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState('');
  return (
    <div className="space-y-3">
      <label className="flex items-center gap-3 rounded-xl border border-line p-3">
        <input
          type="checkbox"
          checked={on}
          disabled={pending}
          onChange={(e) => start(async () => { await setRecordingAutoAdd(e.target.checked); router.refresh(); })}
        />
        <span className="text-sm">
          <span className="block font-semibold">New classes: upload the recording by itself</span>
          <span className="text-muted">{on ? 'The switch starts on for each new class.' : 'The switch starts off; turn it on per class.'}</span>
        </span>
      </label>
      {(
        <button
          type="button"
          className="btn-ghost"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await syncRecordings();
              setNote(r.ok ? (r.added ? `${r.added} recording(s) added.` : 'No new recordings yet.') : r.error);
              router.refresh();
            })
          }
        >
          Check for recordings now
        </button>
      )}
      {note && <p className="text-sm text-muted">{note}</p>}
    </div>
  );
}
