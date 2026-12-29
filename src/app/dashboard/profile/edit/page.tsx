import { Suspense } from 'react';
import { requireUser } from '@/lib/auth';
import { Skeleton } from '@/components/Skeleton';
import { StudentShell } from '@/components/StudentShell';
import { PhotoPicker } from '@/components/PhotoPicker';
import { queryOne } from '@/lib/db';
import { ProfileForms } from '../ProfileForms';

export const metadata = { title: 'Edit profile' };

async function Edit() {
  const user = await requireUser('student');
  const u = await queryOne<{ name: string; phone: string; city: string; country: string }>('SELECT name, phone, city, country FROM users WHERE id = $1', [user.id]);
  if (!u) return null;
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <PhotoPicker id={user.id} name={u.name} photo={user.photo} />
      <ProfileForms only="info" name={u.name} phone={u.phone} city={u.city} country={u.country} asked={false} />
    </div>
  );
}

export default function EditPage() {
  return (
    <StudentShell>
      <Suspense fallback={<Skeleton shape="form" />}>
        <Edit />
      </Suspense>
    </StudentShell>
  );
}
