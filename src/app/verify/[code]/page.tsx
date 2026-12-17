import { Suspense } from 'react';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { CircleX, ShieldCheck } from 'lucide-react';
import { queryOne } from '@/lib/db';
import { certDate } from '@/lib/certificateFields';

export const metadata: Metadata = { title: 'Verify certificate', robots: { index: false, follow: false } };

/** Public: anyone holding a certificate code can check it. Shows only what is printed on the certificate. */
async function Result({ params }: { params: Promise<{ code: string }> }) {
  const code = decodeURIComponent((await params).code).trim().toUpperCase().slice(0, 20);
  const c = /^AM-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)
    ? await queryOne<{ name_text: string; course_text: string; issued_on: string; revoked: boolean; title: string }>(
        `SELECT c.name_text, c.course_text, c.issued_on::text AS issued_on, c.revoked, t.title
           FROM certificates c JOIN certificate_templates t ON t.id = c.template_id WHERE c.code = $1`,
        [code]
      )
    : null;

  if (!c || c.revoked)
    return (
      <div className="text-center">
        <CircleX className="mx-auto text-red-600" size={44} />
        <h1 className="mt-3 text-xl font-bold tracking-tight">{c ? 'This certificate is no longer valid' : 'No certificate with this code'}</h1>
        <p className="mt-1 text-sm text-muted">
          Code <span className="font-mono">{code || '—'}</span>. If you think this is a mistake, contact Al Midrar Institute.
        </p>
      </div>
    );

  return (
    <div className="text-center">
      <ShieldCheck className="mx-auto text-emerald-600" size={44} />
      <p className="mt-3 text-xs font-semibold uppercase tracking-widest text-emerald-700">Valid certificate</p>
      <h1 dir="auto" className="mt-2 text-2xl font-bold tracking-tight">{c.name_text}</h1>
      <p className="mt-2 text-sm text-muted">was given this certificate by Al Midrar Institute</p>
      <dl className="mt-5 space-y-2 text-left text-sm">
        <div className="flex justify-between gap-4 border-b border-line pb-2"><dt className="text-muted">Certificate</dt><dd className="text-right font-medium">{c.title}</dd></div>
        {c.course_text && (
          <div className="flex justify-between gap-4 border-b border-line pb-2"><dt className="text-muted">Course</dt><dd dir="auto" className="text-right font-medium">{c.course_text}</dd></div>
        )}
        <div className="flex justify-between gap-4 border-b border-line pb-2"><dt className="text-muted">Date</dt><dd className="font-medium">{certDate(c.issued_on)}</dd></div>
        <div className="flex justify-between gap-4"><dt className="text-muted">Code</dt><dd className="font-mono">{code}</dd></div>
      </dl>
    </div>
  );
}

export default function VerifyPage(props: PageProps<'/verify/[code]'>) {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <Link href="/" className="mb-6 flex justify-center">
          <Image className="logo-img" src="/logo.png" alt="Al Midrar Institute" width={110} height={78} style={{ height: 'auto' }} />
        </Link>
        <div className="card p-7">
          <Suspense fallback={<p className="text-center text-sm text-muted">Checking…</p>}>
            <Result params={props.params} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
