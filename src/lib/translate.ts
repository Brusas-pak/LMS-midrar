import 'server-only';

/**
 * Urdu ⇄ English through LibreTranslate: free and open source, run on our own server, so exam text
 * never leaves it. Set LIBRETRANSLATE_URL in .env.local (e.g. http://127.0.0.1:5000).
 * LIBRETRANSLATE_API_KEY only if that server was started with keys turned on.
 * Machine translation of religious terms is rough: the admin always checks and edits it.
 */
const base = () => process.env.LIBRETRANSLATE_URL?.trim().replace(/\/+$/, '') || '';

export const translateConfigured = () => /^https?:\/\//.test(base());

const URDU = /[؀-ۿ]/;
/** Urdu if the text is written in Arabic script, else English. */
export const languageOf = (text: string): 'ur' | 'en' => (URDU.test(text) ? 'ur' : 'en');

/**
 * Translates one question and its options in one call. Returns null when the server is down or answers
 * something unexpected, so the admin can still type the translation by hand.
 */
export async function translateQuestion(prompt: string, options: string[], to: 'ur' | 'en') {
  const texts = [prompt, ...options];
  try {
    const res = await fetch(`${base()}/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        q: texts,
        source: to === 'en' ? 'ur' : 'en',
        target: to,
        format: 'text',
        ...(process.env.LIBRETRANSLATE_API_KEY ? { api_key: process.env.LIBRETRANSLATE_API_KEY } : {}),
      }),
      signal: AbortSignal.timeout(60_000),
      cache: 'no-store',
    });
    if (!res.ok) {
      console.error(`Translation: LibreTranslate answered ${res.status}`);
      return null;
    }
    const data: unknown = await res.json();
    const out = (data as { translatedText?: unknown })?.translatedText;
    if (!Array.isArray(out) || out.length !== texts.length || out.some((t) => typeof t !== 'string')) return null;
    const clean = (out as string[]).map((t) => t.trim().slice(0, 2000));
    return { prompt: clean[0], options: clean.slice(1) };
  } catch (e) {
    console.error('Translation: LibreTranslate could not be reached.', e instanceof Error ? e.message : e);
    return null;
  }
}
