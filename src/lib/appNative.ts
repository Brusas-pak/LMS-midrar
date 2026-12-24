'use client';

/**
 * Browser things a phone app's WebView cannot do by itself, done by our Android app (AppTools plugin).
 * Outside the app (or in an older app without the plugin) the normal browser way is used.
 */
type AppTools = {
  print: (o: { title: string }) => Promise<void>;
  saveFile: (o: { name: string; mime: string; data: string }) => Promise<{ name?: string }>;
};
type Cap = { isNativePlatform?: () => boolean; Plugins?: { AppTools?: AppTools }; registerPlugin?: (name: string) => AppTools };

function tools(): AppTools | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as { Capacitor?: Cap }).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  return cap.Plugins?.AppTools ?? cap.registerPlugin?.('AppTools') ?? null;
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
