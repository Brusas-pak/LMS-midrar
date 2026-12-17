'use client';

import { Moon, Sun } from 'lucide-react';

/**
 * Sun / moon switch. The new theme spreads out from the button like light, using the browser's
 * view transitions where available; elsewhere, or when the person asks for less motion, it just switches.
 * The choice is kept in this browser only (localStorage), and applied before the page paints (see layout).
 */
export function ThemeToggle({ className = '' }: { className?: string }) {
  const toggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    const root = document.documentElement;
    const next = !root.classList.contains('dark');
    const apply = () => {
      root.classList.toggle('dark', next);
      try {
        localStorage.setItem('theme', next ? 'dark' : 'light');
      } catch {
        // private mode: the switch still works for this visit
      }
    };
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (still || !('startViewTransition' in document)) return apply();

    const r = e.currentTarget.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const end = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    document.startViewTransition(apply).ready.then(() => {
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] },
        { duration: 650, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', pseudoElement: '::view-transition-new(root)' }
      );
    });
  };

  return (
    <button
      type="button"
      onClick={toggle}
      title="Light / dark"
      aria-label="Switch light or dark theme"
      className={`grid h-9 w-9 place-items-center rounded-full border border-line text-muted transition hover:border-brand hover:text-brand ${className}`}
    >
      <Sun size={17} className="hidden dark:block" />
      <Moon size={17} className="dark:hidden" />
    </button>
  );
}
