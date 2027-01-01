/**
 * The Android apps we give out. Change this with every new app: the download page and the "update" popup inside the app
 * both read it. Pure, so it can be tested.
 *
 * light: 3 MB, for every phone; a class opens in the web window.
 * full: classes in Zoom's own screens, for newer 64-bit phones only. `href` null: it has no place to be downloaded from
 * yet, so nobody is told about it.
 */
export type Release = { version: string; code: number; href: string | null; size: string; from: number };
export const LIGHT: Release & { href: string } = { version: '1.3.1', code: 6, href: '/app/AlMidrar-LMS-1.3.1.apk', size: '3 MB', from: 8 };
export const FULL: Release = { version: '1.4.10', code: 16, href: null, size: '200 MB', from: 9 };

/** The app that is open now, and what its phone can run. A null means the phone did not say. */
export type Installed = { edition: 'light' | 'full'; code: number; android: number | null; bits64: boolean | null };

/** The newer app this phone can run, or null. An older phone is never told about an app it cannot install. */
export function updateFor(i: Installed, full: Release = FULL, light: Release = LIGHT): Release | null {
  if (full.href && i.android !== null && i.android >= full.from && i.bits64 === true && i.code < full.code) return full;
  if (light.href && i.edition === 'light' && (i.android === null || i.android >= light.from) && i.code < light.code) return light;
  return null;
}
