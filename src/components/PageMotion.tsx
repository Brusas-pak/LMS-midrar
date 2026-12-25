'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

/**
 * Going deeper (a list to one item) slides the page in from the right, going back slides it from the left.
 * It only writes one attribute on <main>; the movement is CSS (see "Pages" in globals.css).
 */
export function PageMotion() {
  const path = usePathname();
  const before = useRef<string | null>(null);
  const flip = useRef(0);
  const el = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const was = before.current;
    before.current = path;
    const main = el.current?.closest('main');
    if (!main || was === null || was === path) return;
    const deep = (p: string) => p.split('/').filter(Boolean).length + (p.startsWith('/learn') || p.startsWith('/admin/batches') ? 1 : 0);
    const d = deep(path) - deep(was);
    flip.current ^= 1;
    main.dataset.move = `${d > 0 ? 'next' : d < 0 ? 'back' : 'same'}${flip.current}`;
  }, [path]);
  return <span ref={el} hidden />;
}
