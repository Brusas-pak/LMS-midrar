'use client';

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

  // A small sky: sun, clouds and warm light by day; moon, craters and stars by night.
  return (
    <button
      type="button"
      onClick={toggle}
      title="Light / dark"
      aria-label="Switch light or dark theme"
      className={`theme-sky group relative h-8 w-[60px] shrink-0 overflow-hidden rounded-full shadow-inner ring-1 ring-black/10 transition-[background,box-shadow] duration-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${className}`}
    >
      {/* stars */}
      {[[10, 7, 2], [22, 18, 1.5], [16, 24, 1], [30, 9, 1], [26, 4, 1.5]].map(([x, y, r], i) => (
        <span
          key={i}
          className="sky-star absolute rounded-full bg-white"
          style={{ left: x, top: y, width: r * 2, height: r * 2, animationDelay: `${i * 0.4}s` }}
        />
      ))}
      {/* clouds */}
      <span className="sky-cloud absolute bottom-[3px] right-[6px] h-[9px] w-[22px] rounded-full bg-white/95" />
      <span className="sky-cloud absolute bottom-[8px] right-[12px] h-[9px] w-[11px] rounded-full bg-white/95" />
      {/* knob: sun, turning into the moon */}
      <span className="sky-knob absolute left-[3px] top-[3px] grid h-[26px] w-[26px] place-items-center rounded-full">
        <span className="sky-crater absolute left-[6px] top-[7px] h-[5px] w-[5px] rounded-full" />
        <span className="sky-crater absolute bottom-[6px] right-[6px] h-[7px] w-[7px] rounded-full" />
        <span className="sky-crater absolute right-[8px] top-[5px] h-[3px] w-[3px] rounded-full" />
      </span>
    </button>
  );
}
