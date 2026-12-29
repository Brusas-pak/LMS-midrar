'use client';

export type Ask = { title: string; text: string; /** the red button, "Delete" unless said otherwise */ word?: string };
type Asked = Ask & { answer: (yes: boolean) => void };

let show: ((a: Asked | null) => void) | null = null;
/** The window that asks (components/RemoveAsk, in the staff layout) says it is there. */
export const onAsk = (fn: (a: Asked | null) => void) => {
  show = fn;
  return () => {
    if (show === fn) show = null;
  };
};

const ask = (a: Ask) =>
  new Promise<boolean>((done) => {
    if (!show) return done(window.confirm(`${a.title}\n${a.text}`));
    // A moment later: inside a running transition React would hold the window back until the transition ends.
    setTimeout(() => show?.({ ...a, answer: (yes) => { show?.(null); done(yes); } }));
  });

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The row lifts, falls away, and the rows below close the gap. Returns what brings it back. */
async function fall(row: HTMLElement) {
  row.inert = true;
  const undo = () => {
    row.inert = false;
    row.getAnimations().forEach((a) => a.cancel());
    row.style.overflow = '';
  };
  if (still()) {
    row.animate({ opacity: 0 }, { duration: 1, fill: 'forwards' });
    return undo;
  }
  const s = getComputedStyle(row);
  await row.animate(
    [
      { transform: 'none', opacity: 1 },
      { transform: 'scale(1.015)', opacity: 1, offset: 0.25, backgroundColor: 'rgb(229 72 77 / 0.16)' },
      { transform: 'translateY(14px) rotate(1.2deg) scale(0.9)', opacity: 0, filter: 'blur(3px)', backgroundColor: 'rgb(229 72 77 / 0.22)' },
    ],
    { duration: 380, easing: 'cubic-bezier(0.4, 0, 0.6, 1)', fill: 'forwards' }
  ).finished.catch(() => {});
  if (row.tagName !== 'TR') {
    const zero = { height: '0px', minHeight: '0px', paddingTop: '0px', paddingBottom: '0px', marginTop: '0px', marginBottom: '0px', borderTopWidth: '0px', borderBottomWidth: '0px' };
    row.style.overflow = 'clip';
    await row.animate(
      [{ height: `${row.offsetHeight}px`, minHeight: '0px', paddingTop: s.paddingTop, paddingBottom: s.paddingBottom, marginTop: s.marginTop, marginBottom: s.marginBottom }, zero],
      { duration: 240, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'forwards' }
    ).finished.catch(() => {});
  }
  return undo;
}

/**
 * Takes something off a list: asks first, plays the row away, then tells the server. If the server says no, the row
 * comes back. `from` is the pressed button; its row is the nearest [data-row] or list item.
 * Not confirmed gives { ok: false, error: '' }, so nothing is shown.
 */
export async function removeRow<R extends { ok: boolean }>(from: Element, a: Ask, act: () => Promise<R>): Promise<R | { ok: false; error: string }> {
  if (!(await ask(a))) return { ok: false, error: '' };
  const row = from.closest<HTMLElement>('[data-row], li, tr');
  const undo = row ? await fall(row) : () => {};
  try {
    const r = await act();
    if (!r.ok) undo();
    // The server's new list takes the row away. Still here later: what the server shows is right.
    else setTimeout(() => row?.isConnected && undo(), 6000);
    return r;
  } catch {
    undo();
    return { ok: false, error: 'Connection problem. Try again.' };
  }
}
