import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { VerifyForm } from './VerifyForm';

export const metadata: Metadata = { title: 'Check a certificate', robots: { index: false, follow: true } };

/** Public: type the code printed on a certificate (AM-XXXX-XXXX) to open its check page. */
export default function VerifyStart() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <Link href="/" className="mb-6 flex justify-center">
          <Image className="logo-img" src="/logo.png" alt="Al Midrar Institute" width={110} height={78} style={{ height: 'auto' }} />
        </Link>
        <div className="card p-7 text-center">
          <ShieldCheck className="mx-auto text-brand" size={40} />
          <h1 className="mt-3 text-xl font-bold tracking-tight">Check a certificate</h1>
          <p className="mt-1 text-sm text-muted">Type the code printed on the certificate, or scan its QR code.</p>
          <VerifyForm />
        </div>
      </div>
    </main>
  );
}
