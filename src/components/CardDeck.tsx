'use client';

import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * Cards on top of each other, like a hand of cards: the next one looks out from behind, a little tilted. A sideways
 * swipe (or the arrows) puts the top card at the back and shows the one behind it. All cards keep one height.
 * JavaScript only says which card is on top and how far the finger went; the movement is CSS (.deck in globals.css).
 */
export function CardDeck({ cards, label }: { cards: { key: string; node: ReactNode }[]; label: string }) {
  // The chosen card, by its own key: new data must not turn the deck. None chosen yet = the first (most important) one.
  const [top, setTop] = useState<string | null>(null);
  const [out, setOut] = useState<{ key: string; dir: -1 | 1 } | null>(null);
  const drag = useRef<{ x: number; y: number; dx: number; moved: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const n = cards.length;
  const at = Math.max(0, cards.findIndex((c) => c.key === top));

  const turn = (dir: -1 | 1) => {
    if (n < 2) return;
    clearTimeout(timer.current);
    setOut({ key: cards[at].key, dir });
    setTop(cards[(at + (dir === -1 ? 1 : n - 1)) % n].key);
    // Off to the side first, then it slides in behind the others.
    timer.current = setTimeout(() => setOut(null), 230);
  };

  const down = (e: PointerEvent<HTMLLIElement>) => {
    if (n > 1 && e.isPrimary && !e.button) drag.current = { x: e.clientX, y: e.clientY, dx: 0, moved: false };
  };
  const move = (e: PointerEvent<HTMLLIElement>) => {
    const d = drag.current;
    if (!d) return;
    d.dx = e.clientX - d.x;
    if (!d.moved) {
      if (Math.abs(d.dx) < 8 || Math.abs(d.dx) < Math.abs(e.clientY - d.y)) return;
      d.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      e.currentTarget.dataset.drag = '';
    }
    e.currentTarget.style.setProperty('--dx', `${d.dx}px`);
  };
  const up = (e: PointerEvent<HTMLLIElement>) => {
    const d = drag.current;
    if (!d?.moved) {
      drag.current = null;
      return;
    }
    delete e.currentTarget.dataset.drag;
    e.currentTarget.style.removeProperty('--dx');
    if (e.type === 'pointerup' && Math.abs(d.dx) > 56) turn(d.dx < 0 ? -1 : 1);
    // The click that follows a swipe is not a tap on the card's button.
    setTimeout(() => (drag.current = null), 0);
  };

  return (
    <section className="deck" aria-label={label} aria-roledescription={n > 1 ? 'carousel' : undefined} data-no-swipe={n > 1 ? '' : undefined}>
      <ul data-n={Math.min(n, 3)}>
        {cards.map((c, i) => {
          const pos = (i - at + n) % n;
          return (
            <li
              key={c.key}
              data-pos={Math.min(pos, 3)}
              data-tone={i % 4}
              data-out={out?.key === c.key ? (out.dir === -1 ? 'left' : 'right') : undefined}
              inert={pos !== 0}
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
              onDragStart={(e) => e.preventDefault()}
              onClickCapture={(e) => {
                if (!drag.current?.moved) return;
                e.preventDefault();
                e.stopPropagation();
              }}
            >
              {c.node}
            </li>
          );
        })}
      </ul>
      {n > 1 && (
        <div className="deck-nav">
          <button type="button" aria-label="Previous class" onClick={() => turn(1)}><ChevronLeft size={18} /></button>
          <span aria-hidden="true">{cards.map((c, i) => <i key={c.key} data-on={i === at ? '' : undefined} />)}</span>
          <span className="sr-only" aria-live="polite">Class {at + 1} of {n}</span>
          <button type="button" aria-label="Next class" onClick={() => turn(-1)}><ChevronRight size={18} /></button>
        </div>
      )}
    </section>
  );
}
