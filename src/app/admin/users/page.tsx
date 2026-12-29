import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import Link from 'next/link';
import { ChevronRight, Inbox } from 'lucide-react';
import { UserAvatar } from '@/components/UserAvatar';
import { query } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { AddUserForm, ActiveToggle, DeleteUser, UsersFilter } from './UserControls';
import { ApprovalButtons, MoreTimeButtons, PasswordRequestButtons } from './ApprovalButtons';
import { pendingAccessRequests } from '@/lib/accessRequests';
import { pendingRequests } from '@/lib/pwRequests';
import { BulkUpload, BulkUploadButton } from './BulkUpload';
import { ExportMenu } from './ExportMenu';

export const metadata = { title: 'Users' };

type U = { id: string; name: string; email: string; phone: string; role: string; active: boolean; deleted: boolean; super_admin: boolean; approval: string; n: string };

async function Content({ searchParams }: PageProps<'/admin/users'>) {
  const me = await requireUser('admin');
  const sp = await searchParams;
  const q = String(sp.q || '').trim();
  const role = ['admin', 'trainer', 'student', 'disabled', 'deleted'].includes(String(sp.role)) ? String(sp.role) : '';

  const users = await query<U>(
    `SELECT id, name, email, phone, role, active, approval, super_admin, deleted_at IS NOT NULL AS deleted,
            CASE WHEN role = 'trainer' THEN (SELECT count(*) FROM batch_trainers t WHERE t.user_id = users.id AND t.active)
                 ELSE (SELECT count(*) FROM enrollments e WHERE e.user_id = users.id AND e.status = 'allowed') END AS n
       FROM users
      WHERE (deleted_at IS NOT NULL) = ($1 = 'deleted')
        AND CASE WHEN $1 = 'deleted' THEN true WHEN $1 = 'disabled' THEN NOT active ELSE ($1 = '' OR role = $1) AND (active OR $2 <> '') END
        AND ($2 = '' OR name ILIKE '%' || $2 || '%' OR email ILIKE '%' || $2 || '%' OR phone ILIKE '%' || $2 || '%' OR id::text = $2)
        AND ($3::boolean OR NOT super_admin)
      ORDER BY id DESC LIMIT 200`,
    [role, q, me.superAdmin]
  );

  const pending = await query<{ id: string; name: string; email: string; phone: string; created_at: Date | string }>(
    `SELECT id, name, email, phone, created_at FROM users WHERE approval = 'pending' AND active ORDER BY created_at LIMIT 200`
  );

  const pwRequests = await pendingRequests();
  const timeRequests = await pendingAccessRequests();

  const waiting = pending.length + pwRequests.length + timeRequests.length;

  return (
    <>
    <AppUsers users={users} q={q} role={role} waiting={waiting} />
    <div className="site-only mx-auto max-w-[1680px]">
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="text-xl font-bold tracking-tight">Users</h1>
          <p className="text-sm text-muted">Admins, trainers and students. Open a name for the profile, enrollments and invoices. A disabled account moves to Disabled; a deleted one to Deleted, where it can be restored.</p>
        </div>
        <div className="flex flex-col items-stretch gap-2">
          <ExportMenu />
          <BulkUploadButton />
        </div>
      </div>
      <BulkUpload />
      {pwRequests.length > 0 && (
        <section className="card mb-5 border-amber-300 p-4">
          <h2 className="text-sm font-bold tracking-tight">Students asking for a new password · {pwRequests.length}</h2>
          <p className="text-xs text-muted">Students cannot change their own password. Approve to email them a link (works once, 24 hours). Check it is really them first.</p>
          <ul className="mt-3 divide-y divide-line">
            {pwRequests.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0">
                  <Link href={`/admin/users/${p.user_id}`} className="font-semibold hover:text-brand-dark hover:underline">{p.name}</Link>
                  <span className="block truncate text-xs text-muted">
                    {p.email} · {p.source === 'forgot' ? 'from Forgot password' : 'from their profile'} ·{' '}
                    {new Date(p.created_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi' })}
                  </span>
                </span>
                <PasswordRequestButtons id={p.id} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {timeRequests.length > 0 && (
        <section className="card mb-5 border-amber-300 p-4">
          <h2 className="text-sm font-bold tracking-tight">Students asking for more time · {timeRequests.length}</h2>
          <p className="text-xs text-muted">Their access to the course ended. Give a new last day to open it again, or decline.</p>
          <ul className="mt-3 divide-y divide-line">
            {timeRequests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0">
                  <Link href={`/admin/users/${r.userId}`} className="font-semibold hover:text-brand-dark hover:underline">{r.name}</Link>
                  <span className="block truncate text-xs text-muted">
                    {r.course} · {r.batch} · ended {r.expired} ·{' '}
                    {new Date(r.createdAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi' })}
                  </span>
                  {r.note && <span dir="auto" className="block text-xs italic text-muted">“{r.note}”</span>}
                </span>
                <MoreTimeButtons id={r.id} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {pending.length > 0 && (
        <section className="card mb-5 border-amber-300 p-4">
          <h2 className="text-sm font-bold tracking-tight">New sign-ups waiting for approval · {pending.length}</h2>
          <p className="text-xs text-muted">They cannot sign in until you approve them. Check the name and number first; approving does not enrol them in any course.</p>
          <ul className="mt-3 divide-y divide-line">
            {pending.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0">
                  <Link href={`/admin/users/${p.id}`} className="font-semibold hover:text-brand-dark hover:underline">{p.name}</Link>
                  <span className="block truncate text-xs text-muted">
                    {p.email} · {p.phone || 'no phone'} · {new Date(p.created_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi' })}
                  </span>
                </span>
                <ApprovalButtons id={Number(p.id)} />
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <div className="card overflow-hidden">
          <UsersFilter q={q} role={role} />
          <div className="overflow-x-auto">
            <table className="w-full text-sm [&_:is(td,th)]:!px-3">
              <thead className="bg-paper text-left text-xs text-muted">
                <tr>
                  <th className="px-4 py-2">ID</th>
                  <th className="px-4 py-2">Name</th>
                  <th className="px-4 py-2">Email</th>
                  <th className="px-4 py-2">Phone</th>
                  <th className="px-4 py-2">Role</th>
                  <th className="px-4 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className="border-t border-line transition hover:bg-paper">
                    <td className="px-4 py-2 text-muted"><Link href={`/admin/users/${u.id}`}>{u.id}</Link></td>
                    <td className="px-4 py-2"><Link href={`/admin/users/${u.id}`} className="font-medium hover:text-brand-dark hover:underline">{u.name}</Link></td>
                    <td className="px-4 py-2">{u.email}</td>
                    <td className="px-4 py-2">{u.phone || '—'}</td>
                    <td className="px-4 py-2 capitalize">{u.role}</td>
                    <td className="px-4 py-2">
                      <div className="flex items-center gap-2">
                      {u.deleted ? (
                        <span className="rounded-full bg-paper px-2 py-0.5 text-xs font-semibold text-muted">Deleted</span>
                      ) : u.approval === 'approved' ? (
                        <ActiveToggle id={Number(u.id)} active={u.active} self={Number(u.id) === me.id} />
                      ) : (
                        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${u.approval === 'pending' ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-700'}`}>
                          {u.approval === 'pending' ? 'Waiting' : 'Rejected'}
                        </span>
                      )}
                      {Number(u.id) !== me.id && !u.super_admin && (u.role !== 'admin' || me.superAdmin) && <DeleteUser id={Number(u.id)} name={u.name} role={u.role} deleted={u.deleted} />}
                      </div>
                    </td>
                  </tr>
                ))}
                {users.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-muted">No users found.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
        <aside className="card h-fit p-4">
          <h2 className="mb-3 text-sm font-bold tracking-tight">Add user</h2>
          <AddUserForm />
        </aside>
      </div>
    </div>
    </>
  );
}

/** The phone app's list: search, one chip per kind, one line per person. */
function AppUsers({ users, q, role, waiting }: { users: U[]; q: string; role: string; waiting: number }) {
  const pill = (u: U) =>
    u.deleted ? ['Deleted', 'bg-paper text-muted'] : u.approval === 'pending' ? ['Waiting', 'bg-amber-50 text-amber-800'] : u.approval === 'rejected' ? ['Rejected', 'bg-red-50 text-red-700'] : !u.active ? ['Disabled', 'bg-paper text-muted']
    : u.role === 'trainer' ? ['Trainer', 'bg-violet-50 text-violet-700'] : u.role === 'admin' ? ['Admin', 'bg-ink text-paper'] : ['Student', 'bg-emerald-50 text-emerald-700'];
  return (
    <div className="app-only">
      <UsersFilter q={q} role={role} app />
      {waiting > 0 && !q && (
        <Link href="/admin/waiting" className="card ap-row mt-3.5">
          <span className="ap-ic ap-soft"><Inbox size={20} /></span>
          <span className="ap-text"><b>{waiting} waiting for you</b><small>Sign-ups, passwords, more time</small></span>
          <ChevronRight size={18} />
        </Link>
      )}
      <div className="card mt-3.5 divide-y divide-line overflow-hidden">
        {users.length === 0 && <p className="px-5 py-10 text-center text-sm text-muted">No one found. Try another name, ID or number.</p>}
        {users.map((u) => {
          const [label, tone] = pill(u);
          const n = Number(u.n);
          return (
            <Link key={u.id} href={`/admin/users/${u.id}`} prefetch={false} className="ap-row">
              <UserAvatar id={Number(u.id)} name={u.name} photo={null} className="h-[2.625rem] w-[2.625rem] shrink-0 text-sm" />
              <span className="ap-text">
                <b dir="auto">{u.name}</b>
                <small>ID {u.id}{u.role === 'student' ? ` · ${n || 'no'} ${n === 1 ? 'course' : 'courses'}` : u.role === 'trainer' ? ` · ${n || 'no'} ${n === 1 ? 'batch' : 'batches'}` : ''}</small>
              </span>
              <span className={`ap-pill ${tone}`}>{label}</span>
            </Link>
          );
        })}
      </div>
      {users.length === 200 && <p className="mt-3 text-center text-[13px] text-muted">The newest 200 are shown. Search to find anyone else.</p>}
    </div>
  );
}

export default function UsersPage(props: PageProps<'/admin/users'>) {
  return (
    <Suspense fallback={<Skeleton shape="people" label="Loading users…" />}>
      <Content {...props} />
    </Suspense>
  );
}
