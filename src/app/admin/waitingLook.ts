import { Clock3, FileSignature, KeyRound, LifeBuoy, Printer, UserPlus } from 'lucide-react';
import type { WaitKind } from '@/lib/staffHome';

/** How each kind of waiting request looks, and where it is answered. `many(n)` is its line in the phone app. */
export const WAIT: Record<WaitKind, { icon: typeof Clock3; what: string; tab: string; tone: string; href: (id: string) => string; many: (n: number) => string; text: string }> = {
  signup: { icon: UserPlus, what: 'Sign-up', tab: 'Sign-ups', tone: 'bg-blue-50 text-blue-700', href: () => '/admin/users', many: (n) => `${n} new ${n === 1 ? 'sign-up' : 'sign-ups'}`, text: 'Waiting for approval' },
  ticket: { icon: LifeBuoy, what: 'Support', tab: 'Support', tone: 'bg-emerald-50 text-emerald-700', href: (id) => `/admin/support/${id}`, many: (n) => `${n} support ${n === 1 ? 'ticket' : 'tickets'}`, text: 'Waiting for an answer' },
  time: { icon: Clock3, what: 'Access', tab: 'More time', tone: 'bg-amber-50 text-amber-800', href: () => '/admin/users', many: (n) => `${n} ${n === 1 ? 'asks' : 'ask'} for more time`, text: 'Their course has ended' },
  password: { icon: KeyRound, what: 'Password', tab: 'Passwords', tone: 'bg-amber-50 text-amber-800', href: () => '/admin/users', many: (n) => `${n} ${n === 1 ? 'asks' : 'ask'} for a new password`, text: 'Approve to email a link' },
  lor: { icon: FileSignature, what: 'LoR', tab: 'LoR', tone: 'bg-violet-50 text-violet-700', href: (id) => `/admin/lor/${id}`, many: (n) => `${n} LoR ${n === 1 ? 'request' : 'requests'}`, text: 'Letters and vivas' },
  print: { icon: Printer, what: 'Certificate', tab: 'Certificates', tone: 'ap-soft', href: (id) => `/admin/certificates/requests/${id}`, many: (n) => `${n} printed ${n === 1 ? 'certificate' : 'certificates'}`, text: 'To print or post' },
};
export const WAIT_ORDER: WaitKind[] = ['signup', 'ticket', 'time', 'password', 'lor', 'print'];
