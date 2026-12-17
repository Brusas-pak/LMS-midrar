import { Suspense } from 'react';
import Link from 'next/link';
import { query } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { AddUserForm, ActiveToggle, UsersFilter } from './UserControls';

export const metadata = { title: 'Users' };

type U = { id: string; name: string; email: string; phone: string; role: string; active: boolean };

async function Content({ searchParams }: PageProps<'/admin/users'>) {
  const me = await requireUser('admin');
  const sp = await searchParams;
  const q = String(sp.q || '').trim();
  const role = ['admin', 'trainer', 'student'].includes(String(sp.role)) ? String(sp.role) : '';

  const users = await query<U>(
    `SELECT id, name, email, phone, role, active FROM users
      WHERE ($1 = '' OR role = $1)
        AND ($2 = '' OR name ILIKE '%' || $2 || '%' OR email ILIKE '%' || $2 || '%' OR phone ILIKE '%' || $2 || '%' OR id::text = $2)
      ORDER BY id DESC LIMIT 200`,
    [role, q]
  );

  return (
    <div className="mx-auto max-w-[1680px]">
      <div className="mb-5">
        <h1 className="text-xl font-bold tracking-tight">Users</h1>
        <p className="text-sm text-muted">Admins, trainers and students. Open a name for the profile, enrollments and invoices. Accounts are disabled, never deleted.</p>
      </div>
      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <div className="card overflow-hidden">
          <UsersFilter q={q} role={role} />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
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
                      <ActiveToggle id={Number(u.id)} active={u.active} self={Number(u.id) === me.id} />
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
  );
}

export default function UsersPage(props: PageProps<'/admin/users'>) {
  return (
    <Suspense fallback={<p className="text-sm text-muted">Loading users…</p>}>
      <Content {...props} />
    </Suspense>
  );
}
