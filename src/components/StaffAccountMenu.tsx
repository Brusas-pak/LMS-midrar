'use client';

import { ExternalLink, LayoutDashboard, UserRound } from 'lucide-react';
import { AccountMenu } from './AccountMenu';

const LINKS = [
  { href: '/admin', label: 'Overview', icon: LayoutDashboard },
  { href: '/admin/profile', label: 'My profile & photo', icon: UserRound },
  { href: '/', label: 'Open the website', icon: ExternalLink },
];

/** The staff panel's avatar menu: profile, website and Logout. */
export function StaffAccountMenu(p: { id: number; name: string; email: string; photo: string | null; role: string }) {
  return <AccountMenu id={p.id} name={p.name} email={p.email} photo={p.photo} sub={`${p.role === 'admin' ? 'Admin' : 'Trainer'} · ${p.email}`} links={LINKS} />;
}
