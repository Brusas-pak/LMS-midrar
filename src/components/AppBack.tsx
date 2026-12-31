'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** The tabs' own pages: Back goes from any of them to the first tab, and from the first tab out of the app. */
const HOMES = ['/dashboard', '/admin', '/login', '/'];
const TAB_ROOTS = ['/dashboard/profile', '/admin/schedule', '/admin/users', '/admin/courses', '/admin/results', '/admin/more', '/admin/profile'];

/** One page up, for a page that was opened first (a tapped notification) and has nothing behind it. */
export function parentOf(path: string, role?: 'admin' | 'trainer') {
  const inside = /^(\/learn\/[^/]+|\/admin\/(?:batches|exams)\/[^/]+)\/./.exec(path);
  if (inside) return inside[1];
  if (path.startsWith('/learn/')) return '/dashboard?view=courses';
  if (/^\/admin\/(batches|exams)\//.test(path)) return '/admin/courses';
  if (path.startsWith('/admin/certificates/')) return '/admin/certificates';
  if (/^\/(dashboard|admin)\/(support|invoices|lor|users|notes)\/./.test(path)) return path.replace(/\/[^/]+$/, '');
  if (path === '/admin/waiting') return '/admin';
  if (path === '/admin/profile/password' || path === '/admin/profile/two-step') return '/admin/profile';
  if (path.startsWith('/admin/')) return role === 'trainer' ? '/admin/profile' : '/admin/more';
  if (path.startsWith('/dashboard/initiatives') || path.startsWith('/offers/')) return '/dashboard?view=explore';
  return path.startsWith('/dashboard/') ? '/dashboard/profile' : '/dashboard';
}

/**
 * The phone's own Back button and Back gesture. Our Android app asks this function first (MainActivity):
 * 'stay' = the page dealt with it, 'exit' = this is the first page, so a second press leaves the app.
 */
export function AppBack() {
  const router = useRouter();
  useEffect(() => {
    if (!document.documentElement.dataset.app) return;
    const w = window as unknown as { __appBack?: () => 'stay' | 'exit' };
    w.__appBack = () => {
      // Something is open over the page: Back closes only that.
      const sheet = document.querySelector<HTMLDialogElement>('dialog[open]');
      if (sheet) {
        if (sheet.dispatchEvent(new Event('cancel', { cancelable: true }))) sheet.close();
        return 'stay';
      }
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        return 'stay';
      }
      const notes = document.querySelector<HTMLElement>('[data-note-close]');
      if (notes) {
        notes.click();
        return 'stay';
      }
      const { pathname, search } = location;
      const view = new URLSearchParams(search).get('view');
      if (HOMES.includes(pathname) && !(pathname === '/dashboard' && view && view !== 'home')) return 'exit';
      if (document.querySelector('.exam-list') && !confirm('Leave the exam? Your answers are saved, but the time keeps running.')) return 'stay';
      const root = pathname === '/dashboard' || TAB_ROOTS.includes(pathname);
      if (root && view !== 'explore') router.push(pathname.startsWith('/admin') ? '/admin' : '/dashboard');
      else if (history.length > 1) router.back();
      else router.push(parentOf(pathname));
      return 'stay';
    };
    return () => {
      delete w.__appBack;
    };
  }, [router]);
  return null;
}
