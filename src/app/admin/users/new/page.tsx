import { Suspense } from 'react';
import { Skeleton } from '@/components/Skeleton';
import { requireUser } from '@/lib/auth';
import { BulkUpload, BulkUploadButton } from '../BulkUpload';
import { ExportMenu } from '../ExportMenu';
import { AddUserForm } from '../UserControls';

export const metadata = { title: 'Add users' };

/** The phone app's page for adding one user or many, and the Excel lists (the website has these beside its table). */
async function Content() {
  await requireUser('admin');
  return (
    <div className="stack">
      <section className="card p-4"><h2 className="mb-3 text-[17px] font-bold tracking-tight">One user</h2><AddUserForm /></section>
      <h2 className="ap-h">Many users</h2>
      <div className="mb-3 grid grid-cols-2 gap-2.5"><BulkUploadButton /><ExportMenu /></div>
      <BulkUpload />
    </div>
  );
}

export default function AddUsersPage() {
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="site-only mb-4 text-xl font-bold tracking-tight">Add users</h1>
      <Suspense fallback={<Skeleton shape="form" />}>
        <Content />
      </Suspense>
    </div>
  );
}
