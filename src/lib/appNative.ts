'use client';

import type { Installed } from './appRelease';

/**
 * Browser things a phone app's WebView cannot do by itself, done by our Android app (AppTools plugin).
 * Outside the app (or in an older app without the plugin) the normal browser way is used.
 */
type AppTools = {
  print: (o: { title: string }) => Promise<void>;
  saveFile: (o: { name: string; mime: string; data: string }) => Promise<{ name?: string }>;
  classOn?: (o: { title: string }) => Promise<void>;
  classOff?: () => Promise<void>;
  lastCrash: () => Promise<{ text: string }>;
  crashSent: () => Promise<void>;
  appInfo?: () => Promise<{ code: number; android: number; bits64: boolean }>;
  zoomOpen: (o: object) => Promise<void>;
  zoomBack: () => Promise<void>;
  zoomSmall: () => Promise<void>;
  zoomLeave: () => Promise<void>;
  zoomEnd?: () => Promise<void>;
  zoomRemove?: (o: { id: string }) => Promise<void>;
  zoomCoHost: (o: { id: string; key: string }) => Promise<void>;
  addListener: (event: 'zoom', fn: (e: ZoomEvent) => void) => Promise<{ remove: () => Promise<void> }>;
};
export type ZoomEvent = { type: 'joined' | 'left' | 'failed' | 'tick' | 'small'; error?: string; host?: boolean; people?: { id: string; key: string; name: string }[]; staff?: { id: string; key: string }[] };
type Cap = { PluginHeaders?: { name: string; methods?: { name: string }[] }[]; isNativePlatform?: () => boolean; Plugins?: { AppTools?: AppTools }; registerPlugin?: (name: string) => AppTools };

function tools(): AppTools | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as { Capacitor?: Cap }).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  return cap.Plugins?.AppTools ?? cap.registerPlugin?.('AppTools') ?? null;
}

/** Tell our app a live class is on (or over), so Android keeps its sound and microphone running behind the home screen. */
export function classInApp(on: boolean, title = '') {
  const t = tools();
  // An older app has no such call and answers with an error: the class still works while the app is on screen.
  try {
    const r = on ? t?.classOn?.({ title: title.slice(0, 80) }) : t?.classOff?.();
    r?.catch(() => {});
  } catch {}
}

const appCan = (method: string) =>
  !!(window as unknown as { Capacitor?: Cap }).Capacitor?.PluginHeaders?.some((p) => p.name === 'AppTools' && p.methods?.some((m) => m.name === method));

/** Which of our apps this is. Null in a browser. Apps before 1.4.6 cannot say it: known by what they can do. */
export async function installedApp(): Promise<Installed | null> {
  const t = tools();
  if (!t) return null;
  const edition = appCan('zoomOpen') ? 'full' : 'light';
  if (appCan('appInfo')) {
    try {
      const i = await t.appInfo!();
      return { edition, code: Number(i.code) || 0, android: Number(i.android) || null, bits64: !!i.bits64 };
    } catch {
      return null;
    }
  }
  const code = appCan('zoomSmall') ? 11 : appCan('crashSent') ? 10 : edition === 'full' ? 7 : 6;
  const m = /Android (\d+)/.exec(navigator.userAgent);
  // A 64-bit phone says aarch64, or armv8l to a 32-bit page; a real 32-bit phone says armv7l.
  const cpu = navigator.platform;
  return { edition, code, android: m ? Number(m[1]) : null, bits64: /aarch64|armv8/i.test(cpu) ? true : /armv7/i.test(cpu) ? false : null };
}

/** The app closed by itself last time: its reason goes to the audit log. Quiet on every other start and in a browser. */
let crashAsked = false;
export function sendAppCrash() {
  const t = tools();
  // 1.4.1 cannot answer this (it asked for the page's address on the wrong thread), so its reports wait for the update.
  if (!t || crashAsked || !appCan('crashSent') || /^\/(login|signup)/.test(location.pathname)) return;
  crashAsked = true;
  t.lastCrash()
    .then(async ({ text }) => {
      if (!text) return;
      const r = await fetch('/api/app-crash', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
      // The app forgets the report only when it is safe on the server.
      if (r.ok) await t.crashSent();
      else crashAsked = false;
    })
    .catch(() => {
      crashAsked = false;
    });
}

/**
 * Classes in Zoom's own screens for everybody with the large app. On since 2026-12-29: a class ran in them on a real
 * phone with 1.4.3. After a crash there the app itself opens the web window instead (CrashNote). False: always the web window.
 */
export const ZOOM_SCREENS = true;

/**
 * Zoom's own class screens inside our app. Null in a browser or an older app: the web class is used. `zoomSmall` came
 * with 1.4.5: before it, Zoom wiped the app's cookies (the student was signed out and not marked present), and the class
 * could not be made small. See ZOOM_SCREENS.
 */
export function zoomInApp() {
  const t = tools();
  if (!t || !appCan('zoomOpen') || !appCan('zoomSmall')) return null;
  const quiet = (p: Promise<void>) => void p.catch(() => {});
  return {
    open: (c: { signature?: string; meetingNumber?: string; passWord?: string; userName?: string; userEmail?: string; zak?: string; customerKey?: string; host?: boolean }) =>
      t.zoomOpen({ signature: c.signature, meetingNumber: String(c.meetingNumber), passWord: c.passWord ?? '', userName: c.userName, userEmail: c.userEmail ?? '', zak: c.zak ?? '', customerKey: c.customerKey ?? '', host: !!c.host }),
    back: () => quiet(t.zoomBack()),
    leave: () => quiet(t.zoomLeave()),
    /** Ends the class for everybody; fails when this person is not the host. Null before 1.4.6: Zoom's own button does it. */
    end: appCan('zoomEnd') ? () => t.zoomEnd!() : null,
    remove: (id: string) => appCan('zoomRemove') && quiet(t.zoomRemove!({ id })),
    coHost: (id: string, key: string) => quiet(t.zoomCoHost({ id, key })),
    listen: (fn: (e: ZoomEvent) => void) => {
      const l = t.addListener('zoom', (e) => {
        fn(e);
        // The app may have kept a note about this class (its small window): asked for again, once the class is over.
        if (e.type !== 'left') return;
        crashAsked = false;
        sendAppCrash();
      });
      return () => void Promise.resolve(l).then((h) => h.remove()).catch(() => {});
    },
  };
}

/**
 * Zoom may also empty the page's own storage (theme, unsaved notes). Called on every event of the class: a mark tells
 * whether the storage was wiped; then what it held at the last event is put back, without touching anything newer.
 */
export function holdStorage() {
  const MARK = 'lms.class.on';
  let had: [string, string][] = [];
  const look = (first = false) => {
    try {
      if (first) localStorage.setItem(MARK, '1');
      if (localStorage.getItem(MARK)) had = Object.entries({ ...localStorage });
      else for (const [k, v] of had) if (localStorage.getItem(k) === null) localStorage.setItem(k, v);
    } catch {}
  };
  look(true);
  return () => look();
}

/** Print (or save as PDF) the current page. */
export async function printPage(title = document.title) {
  const t = tools();
  if (t) {
    try {
      await t.print({ title: title.slice(0, 80) });
      return;
    } catch {
      // An older app: fall through to the browser way.
    }
  }
  window.print();
}

/** Save a file made on the page (PDF or picture). Returns false when the browser way should be used. */
export async function saveInApp(blob: Blob, name: string): Promise<boolean> {
  const t = tools();
  if (!t) return false;
  const data = await new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1] ?? '');
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
  try {
    await t.saveFile({ name, mime: blob.type, data });
    return true;
  } catch {
    return false;
  }
}

/** Saves a file made or fetched by the page: through our phone app when there, else as a normal browser download. */
export async function saveFile(blob: Blob, name: string) {
  if (await saveInApp(blob, name)) return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
