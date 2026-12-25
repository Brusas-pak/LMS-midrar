import Link from 'next/link';
import { AccessDate } from '@/components/AccessDate';
import { ReopenExpired } from './ReopenExpired';

export type Enrolled = {
  id: number;
  userId: number;
  name: string;
  email: string;
  status: string;
  expires: string;
  expired: boolean;
  watched: number; // videos completed
};

/**
 * Who is enrolled in this batch: a list to look at. Enrolling and unenrolling happen on the student's
 * profile (Users → student), in one place, like the old LMS.
 */
export function Students({ rows, isAdmin, reopen, batchEnd }: { rows: Enrolled[]; isAdmin: boolean; batchEnd: string; reopen?: { batchId: number; until: string } }) {
  const expired = rows.filter((r) => r.expired && r.status === 'allowed').length;
  return (
    <div>
      {isAdmin && (
        <p className="rounded-xl bg-paper px-3 py-2 text-xs text-muted">
          To enroll someone, open their profile in{' '}
          <Link href="/admin/users?role=student" className="font-semibold text-brand-dark hover:underline">Users</Link>.
        </p>
      )}
      {isAdmin && reopen && expired > 0 && <ReopenExpired batchId={reopen.batchId} count={expired} until={reopen.until} />}
      <ul className="mt-2 divide-y divide-line text-sm">
        {rows.length === 0 && <li className="py-2 text-xs text-muted">No students enrolled yet.</li>}
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-2 py-2">
            <div className="min-w-0 flex-1">
              {isAdmin ? (
                <Link href={`/admin/users/${r.userId}?tab=courses`} className="block truncate font-medium hover:text-brand-dark hover:underline">{r.name}</Link>
              ) : (
                <p className="truncate font-medium">{r.name}</p>
              )}
              {/* Contact details and access dates are for the office only. */}
              {isAdmin && (
                <p className="truncate text-xs text-muted">
                  {r.email}
                  {` · ${r.watched} video${r.watched === 1 ? '' : 's'} done`}
                </p>
              )}
              {isAdmin && r.status === 'allowed' && (
                <div className="mt-1 text-xs text-muted">Until <AccessDate id={r.id} name={r.name} until={r.expires || null} batchEnd={batchEnd || null} expired={r.expired} /></div>
              )}
            </div>
            {!isAdmin ? null : r.status === 'blocked' ? (
              <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700">Unenrolled</span>
            ) : r.expired ? (
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">Expired</span>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
