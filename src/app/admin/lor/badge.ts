import type { LorStatus } from '@/lib/lor';

export const BADGE: Record<LorStatus, [string, string]> = {
  pending: ['New', 'bg-amber-100 text-amber-800'],
  viva: ['Viva set', 'bg-sky-100 text-sky-800'],
  approved: ['Approved', 'bg-emerald-100 text-emerald-800'],
  rejected: ['Not approved', 'bg-red-100 text-red-700'],
  withdrawn: ['Withdrawn', 'bg-gray-100 text-gray-700'],
};
