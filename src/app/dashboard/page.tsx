import { Suspense } from 'react';
import Image from 'next/image';
import { LogOut } from 'lucide-react';
import { logout } from '@/app/actions/auth';
import { requireUser } from '@/lib/auth';

export const metadata = { title: 'My Courses' };

async function Greeting() {
  const user = await requireUser('student');
  return (
    <div className="card p-8">
      <h1 className="text-2xl font-bold tracking-tight">Assalam u alaikum, {user.name}</h1>
      <p className="mt-2 text-sm text-muted">
        Your courses, live classes and recordings will appear here. (Student side comes in the next phases.)
      </p>
    </div>
  );
}

export default function Dashboard() {
  return (
    <div className="min-h-screen">
      <header className="flex h-16 items-center justify-between border-b border-line bg-white px-6">
        <div className="flex items-center gap-2">
          <Image src="/logo.png" alt="" width={44} height={31} style={{ height: "auto" }} />
          <span className="text-sm font-bold tracking-tight">Al Midrar LMS</span>
        </div>
        <form action={logout}>
          <button className="btn-ghost"><LogOut size={16} /> Sign out</button>
        </form>
      </header>
      <main className="mx-auto max-w-4xl p-6">
        <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
          <Greeting />
        </Suspense>
      </main>
    </div>
  );
}
