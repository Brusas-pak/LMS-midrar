/**
 * Reads a sign-in's device from what the browser sends: the User-Agent, the newer "client hints"
 * (exact Android model, Windows 10 or 11) and a few values our sign-in page adds (screen, time zone,
 * language). Pure, so it can be tested. Browser-sent values can be faked by a determined person, so
 * the security log shows them as "reported by the browser"; the IP and place come from the server.
 */

export type DeviceInfo = {
  kind: 'Mobile' | 'Tablet' | 'Computer' | 'Unknown';
  os: string;
  browser: string;
  model?: string;
  /** From the hosting network (Vercel) or our own server: never from the browser. */
  country?: string;
  region?: string;
  city?: string;
  postal?: string;
  lat?: string;
  lon?: string;
  netTz?: string;
  /** Reported by the browser. */
  screen?: string;
  tz?: string;
  lang?: string;
  cores?: string;
  memory?: string;
  touch?: string;
  conn?: string;
  ua: string;
};

const clip = (v: unknown, n = 60) =>
  String(v ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, n);

/** Client hints come quoted: "Android" → Android. */
const unq = (v: string | null | undefined) => clip((v ?? '').replace(/^"|"$/g, ''));

/** Our Android app adds this word to its User-Agent (capacitor.config.json). */
export const OUR_APP = /\bAlMidrarApp\b/;

/** A phone's Chrome with "Desktop site" on calls itself a Linux computer; its touch screen gives it away. */
const desktopSite = (d: Partial<DeviceInfo>) => d.os === 'Linux' && /^yes/.test(d.touch ?? '') && Math.min(...(d.screen ?? '').split('@')[0].split('x').map(Number)) < 600;

export function parseDevice(ua: string, hints: { platform?: string | null; platformVersion?: string | null; mobile?: string | null; model?: string | null; brands?: string | null } = {}): Pick<DeviceInfo, 'kind' | 'os' | 'browser' | 'model'> {
  const u = ua || '';
  let os = 'Unknown';
  let m: RegExpMatchArray | null;
  if ((m = u.match(/Windows NT (\d+\.\d+)/))) os = m[1] === '10.0' ? 'Windows 10/11' : m[1] === '6.3' ? 'Windows 8.1' : m[1] === '6.1' ? 'Windows 7' : `Windows NT ${m[1]}`;
  else if ((m = u.match(/Android (\d+(?:\.\d+)?)/))) os = `Android ${m[1]}`;
  else if (/Android/.test(u)) os = 'Android';
  else if ((m = u.match(/(?:iPhone|CPU) OS (\d+)[_.](\d+)/))) os = `iOS ${m[1]}.${m[2]}`;
  else if ((m = u.match(/iPad.*OS (\d+)[_.](\d+)/))) os = `iPadOS ${m[1]}.${m[2]}`;
  else if (/CrOS/.test(u)) os = 'ChromeOS';
  else if ((m = u.match(/Mac OS X (\d+)[_.](\d+)/))) os = `macOS ${m[1]}.${m[2]}`;
  else if (/Linux/.test(u)) os = 'Linux';

  // Client hints are more exact where the browser sends them (Chrome, Edge, Opera, Samsung).
  const plat = unq(hints.platform);
  const pv = unq(hints.platformVersion);
  if (plat === 'Windows' && pv) os = Number(pv.split('.')[0]) >= 13 ? 'Windows 11' : 'Windows 10';
  else if (plat === 'Android' && pv) os = `Android ${pv.split('.')[0]}`;
  else if (plat === 'macOS' && pv) os = `macOS ${pv.split('.').slice(0, 2).join('.')}`;

  let browser = 'Unknown';
  if ((m = u.match(/Edg(?:e|A|iOS)?\/(\d+)/))) browser = `Edge ${m[1]}`;
  else if ((m = u.match(/OPR\/(\d+)/))) browser = `Opera ${m[1]}`;
  else if ((m = u.match(/SamsungBrowser\/(\d+)/))) browser = `Samsung Internet ${m[1]}`;
  else if ((m = u.match(/(?:Firefox|FxiOS)\/(\d+)/))) browser = `Firefox ${m[1]}`;
  else if ((m = u.match(/(?:Chrome|CriOS)\/(\d+)/))) browser = `Chrome ${m[1]}`;
  else if ((m = u.match(/Version\/(\d+).*Safari/))) browser = `Safari ${m[1]}`;
  if (OUR_APP.test(u)) browser = 'LMS app';
  else if (/; wv\)/.test(u) || /FBAN|FBAV|Instagram/.test(u)) browser += ' (in-app)';

  let kind: DeviceInfo['kind'] = 'Unknown';
  if (/iPad|Tablet/.test(u) || (/Android/.test(u) && !/Mobile/.test(u))) kind = 'Tablet';
  else if (/Mobi|iPhone|Android/.test(u) || unq(hints.mobile) === '?1') kind = 'Mobile';
  else if (/Windows|Macintosh|X11|CrOS|Linux/.test(u)) kind = 'Computer';

  let model = unq(hints.model) || undefined;
  if (!model && (m = u.match(/Android [\d.]+; (?:[a-z]{2}-[a-z]{2}; )?([^;)]+?)(?: Build|\))/i)) && m[1] !== 'K') model = clip(m[1], 40);
  if (!model && /iPhone/.test(u)) model = 'iPhone';
  if (!model && /iPad/.test(u)) model = 'iPad';
  return { kind, os, browser, model };
}

/** The extras our sign-in page sends (JSON in a hidden field). Only known keys, short strings. */
export function cleanClient(raw: string): Pick<DeviceInfo, 'screen' | 'tz' | 'lang' | 'cores' | 'memory' | 'touch' | 'conn'> {
  let o: Record<string, unknown> = {};
  try {
    const v = JSON.parse(String(raw || '{}').slice(0, 600));
    if (v && typeof v === 'object' && !Array.isArray(v)) o = v;
  } catch {}
  const out: Record<string, string> = {};
  for (const k of ['screen', 'tz', 'lang', 'cores', 'memory', 'touch', 'conn'] as const) {
    const s = clip(o[k], 40);
    if (s) out[k] = s;
  }
  return out;
}

/** One short line for lists: "Chrome 131 on Windows 11 · Computer". */
export function deviceLine(d: Partial<DeviceInfo> | null | undefined): string {
  if (!d || !d.browser) return 'Older sign-in (device not recorded)';
  // Sign-ins saved before the app had its own name here.
  const browser = OUR_APP.test(d.ua ?? '') ? 'LMS app' : d.browser;
  if (desktopSite(d)) return `${browser} on an Android phone ("Desktop site" is on) · Mobile`;
  const what = [d.model && d.model !== d.kind ? d.model : null, d.kind && d.kind !== 'Unknown' ? d.kind : null].filter(Boolean).join(', ');
  return `${browser} on ${d.os || 'unknown system'}${what ? ` · ${what}` : ''}`;
}

/** "Lahore, Punjab, PK". */
export function placeLine(d: Partial<DeviceInfo> | null | undefined): string {
  if (!d) return '';
  return [d.city, d.region, d.country].filter(Boolean).join(', ');
}
