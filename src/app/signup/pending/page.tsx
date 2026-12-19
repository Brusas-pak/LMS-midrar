import Link from 'next/link';
import { Clock, MessageCircle } from 'lucide-react';
import { PublicFooter, PublicHeader } from '../../PublicFrame';
import { INSTITUTE } from '@/lib/institute';

export const metadata = { title: 'Account waiting for approval' };

export default function SignupPending() {
  return (
    <div className="min-h-screen overflow-x-clip">
      <PublicHeader />
      <main className="mx-auto max-w-xl px-4 py-16 sm:px-6">
        <div className="card p-8 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-brand-soft text-brand-dark">
            <Clock size={26} />
          </span>
          <h1 className="mt-4 text-2xl font-extrabold tracking-tight">Your account is waiting for approval</h1>
          <p className="mt-3 text-muted">
            Thank you for registering. The Al Midrar office checks every new account. Once it is approved, we will let you
            know on WhatsApp or email, and you can sign in with the email and password you chose.
          </p>
          <p className="mt-4 text-sm text-muted">
            In a hurry? Message us on WhatsApp at {INSTITUTE.phones.join(' or ')}.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link href="/" className="btn-ghost">Back to home</Link>
            <a href={`https://wa.me/92${INSTITUTE.phones[0].replace(/\D/g, '').slice(1)}`} target="_blank" rel="noopener noreferrer" className="btn-primary">
              <MessageCircle size={16} /> WhatsApp us
            </a>
          </div>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
