import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import { requireUser } from '@/lib/auth';
import { PhotoPicker } from '@/components/PhotoPicker';
import { PasswordForm } from './PasswordForm';

export const metadata = { title: 'My profile' };

async function Me() {
  const user = await requireUser('admin', 'trainer');
  return (
    <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
      <section className="card h-fit p-6 text-center">
        <PhotoPicker id={user.id} name={user.name} photo={user.photo} />
        <h1 className="mt-3 text-xl font-bold tracking-tight">{user.name}</h1>
        <p className="text-sm capitalize text-muted">{user.role}</p>
        <p className="mt-1 truncate text-sm text-muted">{user.email}</p>
      </section>
      <PasswordForm />
    </div>
  );
}

export default function AdminProfile() {
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="mb-5 text-xl font-bold tracking-tight">My profile</h1>
      <Suspense fallback={<Skeleton />}>
        <Me />
      </Suspense>
    </div>
  );
}
