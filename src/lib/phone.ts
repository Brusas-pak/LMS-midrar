/**
 * WhatsApp numbers. Accepts the ways people write them and stores one form, +<country code><number>
 * (E.164), which wa.me links open directly.
 *   0300 1234567, 3001234567, 92 300 1234567, 0092…, +92-300-1234567  ->  +923001234567
 *   +44 7700 900123                                                    ->  +447700900123
 * Pakistani numbers must be mobile (+92 3xx, 10 digits after 92), since landlines have no WhatsApp.
 * Returns '' for an empty field and null for anything that is not such a number.
 */
export function normalizePhone(raw: string): string | null {
  let s = String(raw ?? '').trim();
  if (!s) return '';
  if (s.length > 25) return null;
  s = s.replace(/[\s().-]/g, '');
  if (s.startsWith('00')) s = '+' + s.slice(2);
  if (/^03\d{9}$/.test(s)) s = '+92' + s.slice(1);
  else if (/^3\d{9}$/.test(s)) s = '+92' + s;
  else if (/^92\d{10}$/.test(s)) s = '+' + s;
  if (!/^\+[1-9]\d{7,14}$/.test(s)) return null;
  if (s.startsWith('+92') && !/^\+923\d{9}$/.test(s)) return null;
  return s;
}

export const PHONE_ERROR = 'Write a WhatsApp number with country code, like +92 300 1234567 (or 0300 1234567).';
export const PHONE_HINT = 'e.g. +92 300 1234567';
/** For the input itself: the browser refuses letters and over-long numbers before sending. */
export const PHONE_INPUT = {
  type: 'tel',
  inputMode: 'tel' as const,
  maxLength: 20,
  pattern: '[+0-9 ()\\-]{10,20}',
  title: PHONE_ERROR,
  placeholder: PHONE_HINT,
};
