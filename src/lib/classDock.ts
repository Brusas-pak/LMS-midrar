'use client';

import { useSyncExternalStore } from 'react';

/** The live class this browser tab has open. It lives above the pages, so moving around the portal never closes it. */
export type OpenClass = { id: number; title: string; /** the class page */ href: string; /** where "minimise" goes */ back: string; staff: boolean; /** an admin tries Zoom's own screens in our app */ zoomScreens?: boolean };
type State = {
  open: OpenClass | null;
  phase: 'opening' | 'in' | 'busy' | 'kicked';
  takeover: boolean;
  /** goes up to load the class window again */
  turn: number;
  /** the app's Zoom screens failed here: this class opens in the web class */
  web: boolean;
  /** a class this person left, so its page does not put them straight back in */
  left: number;
  /** Leave was pressed: Zoom needs a moment to go properly */
  leaving: boolean;
};

let state: State = { open: null, phase: 'opening', takeover: false, turn: 0, left: 0, web: false, leaving: false };
const none = state;
const subs = new Set<() => void>();
const set = (s: Partial<State>) => {
  state = { ...state, ...s };
  subs.forEach((f) => f());
};
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};

export const useClassDock = () => useSyncExternalStore(subscribe, () => state, () => none);

/** Open a class, or come back to it when it is already open. Another class that is open must be left first. */
export function openClass(c: OpenClass): boolean {
  if (state.open && state.open.id !== c.id) return false;
  if (state.open) return true;
  set({ open: c, phase: 'opening', takeover: false, turn: state.turn + 1, left: 0, web: false });
  return true;
}
/** Load it again, asking to move the class from the other device to this one. */
export const takeClassHere = () => set({ phase: 'opening', takeover: true, turn: state.turn + 1 });
export const classOnWeb = () => set({ web: true, phase: 'opening', turn: state.turn + 1 });
export const classPhase = (phase: State['phase']) => set({ phase });
/** The class goes on in Zoom Workplace: every tab of this browser that has it open leaves, and gets a moment to do so. */
export async function leaveInBrowser(id: number) {
  try {
    const held = (await navigator.locks.query()).held?.some((l) => l.name === `lms-class-${id}`);
    if (!held) return;
    const chan = new BroadcastChannel(`lms-class-${id}`);
    chan.postMessage('app');
    await new Promise((r) => setTimeout(r, 2000));
    chan.close();
  } catch {
    // An old browser without locks: the class page leaves when it is closed.
  }
}
/** What the open class window can do for buttons elsewhere on the page ("You are in the class"). */
let hands: { leave: () => void; back?: () => void } | null = null;
export const classHands = (h: { leave: () => void; back?: () => void }) => {
  hands = h;
  return () => {
    if (hands === h) hands = null;
  };
};
export const leaveClass = () => {
  set({ leaving: true });
  if (hands) hands.leave();
  else classClosed();
};
/** Back into Zoom's own screens; false when the class is a window of this page (then its page is opened). */
export const backToClass = () => {
  if (!hands?.back || state.phase !== 'in') return false;
  hands.back();
  return true;
};
export const phaseNow = () => state.phase;
/** True while this tab has a class open. */
export const classOpen = () => state.open !== null;
export const classClosed = () => state.open && set({ left: state.open.id, open: null, phase: 'opening', takeover: false, leaving: false });
