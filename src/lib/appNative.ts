'use client';

/**
 * Browser things a phone app's WebView cannot do by itself, done by our Android app (AppTools plugin).
 * Outside the app (or in an older app without the plugin) the normal browser way is used.
 */
type AppTools = {
  print: (o: { title: string }) => Promise<void>;
  saveFile: (o: { name: string; mime: string; data: string }) => Promise<{ name?: string }>;
  classOn?: (o: { title: string }) => Promise<void>;
  classOff?: () => Promise<void>;
};
type Cap = { isNativePlatform?: () => boolean; Plugins?: { AppTools?: AppTools }; registerPlugin?: (name: string) => AppTools };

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
