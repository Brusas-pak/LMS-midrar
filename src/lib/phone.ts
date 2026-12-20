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

/** Country picker for phone fields (as on the LoR site): local number lengths after any leading 0. */
export interface DialCountry {
  iso: string;
  name: string;
  dial: string;
  example: string;
  minDigits: number;
  maxDigits: number;
}
export const DIAL_COUNTRIES: DialCountry[] = [
  { iso: 'PK', name: 'Pakistan', dial: '+92', example: '300 1234567', minDigits: 10, maxDigits: 10 },
  { iso: 'SA', name: 'Saudi Arabia', dial: '+966', example: '50 123 4567', minDigits: 9, maxDigits: 9 },
  { iso: 'AE', name: 'United Arab Emirates', dial: '+971', example: '50 123 4567', minDigits: 9, maxDigits: 9 },
  { iso: 'QA', name: 'Qatar', dial: '+974', example: '3312 3456', minDigits: 8, maxDigits: 8 },
  { iso: 'KW', name: 'Kuwait', dial: '+965', example: '500 12345', minDigits: 8, maxDigits: 8 },
  { iso: 'OM', name: 'Oman', dial: '+968', example: '9212 3456', minDigits: 8, maxDigits: 8 },
  { iso: 'BH', name: 'Bahrain', dial: '+973', example: '3600 1234', minDigits: 8, maxDigits: 8 },
  { iso: 'GB', name: 'United Kingdom', dial: '+44', example: '7400 123456', minDigits: 10, maxDigits: 10 },
  { iso: 'US', name: 'United States / Canada', dial: '+1', example: '201 555 0123', minDigits: 10, maxDigits: 10 },
  { iso: 'AU', name: 'Australia', dial: '+61', example: '412 345 678', minDigits: 9, maxDigits: 9 },
  { iso: 'DE', name: 'Germany', dial: '+49', example: '1512 3456789', minDigits: 10, maxDigits: 11 },
  { iso: 'IE', name: 'Ireland', dial: '+353', example: '85 012 3456', minDigits: 9, maxDigits: 9 },
  { iso: 'TR', name: 'Türkiye', dial: '+90', example: '501 234 5678', minDigits: 10, maxDigits: 10 },
  { iso: 'MY', name: 'Malaysia', dial: '+60', example: '12 345 6789', minDigits: 9, maxDigits: 10 },
  { iso: 'EG', name: 'Egypt', dial: '+20', example: '100 123 4567', minDigits: 10, maxDigits: 10 },
  { iso: 'IN', name: 'India', dial: '+91', example: '81234 56789', minDigits: 10, maxDigits: 10 },
  { iso: 'BD', name: 'Bangladesh', dial: '+880', example: '1812 345678', minDigits: 10, maxDigits: 10 },
  { iso: 'ZA', name: 'South Africa', dial: '+27', example: '71 123 4567', minDigits: 9, maxDigits: 9 },
  { iso: 'XX', name: 'Other country', dial: '+', example: 'country code + number', minDigits: 8, maxDigits: 15 },
];
const OTHER = DIAL_COUNTRIES[DIAL_COUNTRIES.length - 1];

/** Splits a stored number (+923001234567) into its country and the local part, for the picker. */
export function splitPhone(stored: string): { country: DialCountry; local: string } {
  const s = String(stored ?? '').replace(/[^\d+]/g, '');
  if (!s) return { country: DIAL_COUNTRIES[0], local: '' };
  const hit = DIAL_COUNTRIES.filter((c) => c !== OTHER && s.startsWith(c.dial)).sort((a, b) => b.dial.length - a.dial.length)[0];
  return hit ? { country: hit, local: s.slice(hit.dial.length) } : { country: OTHER, local: s.replace(/^\+/, '') };
}

function localDigits(c: DialCountry, local: string) {
  const d = local.replace(/\D/g, '');
  return c === OTHER ? d : d.replace(/^0/, '');
}

/** The full number the form sends, e.g. "+92 3001234567"; '' when nothing is typed. */
export function joinPhone(c: DialCountry, local: string): string {
  const d = localDigits(c, local);
  if (!d) return '';
  return c === OTHER ? `+${d}` : `${c.dial} ${d}`;
}

/** Wrong length for the chosen country, or a Pakistani number that is not a mobile. */
export function phoneLengthWrong(c: DialCountry, local: string): boolean {
  const d = localDigits(c, local);
  if (!d) return false;
  if (d.length < c.minDigits || d.length > c.maxDigits) return true;
  return c.iso === 'PK' && !d.startsWith('3');
}

/** While typing: keeps digits, spaces and dashes, and takes no digit past the country's length. */
export function trimPhoneTyping(c: DialCountry, raw: string): string {
  const cleaned = raw.replace(/[^\d\s-]/g, '');
  const first = cleaned.replace(/\D/g, '').charAt(0);
  const limit = c.maxDigits + (c !== OTHER && first === '0' ? 1 : 0);
  let n = 0;
  let out = '';
  for (const ch of cleaned) {
    if (/\d/.test(ch)) {
      if (n >= limit) break;
      n++;
    }
    out += ch;
  }
  return out.replace(/\s{2,}/g, ' ');
}

export const PHONE_ERROR = 'Check the WhatsApp number: pick the country, then write the number, like 300 1234567.';
export const PHONE_HINT = 'e.g. +92 300 1234567';
/** For the input itself: the browser refuses letters and over-long numbers before sending. */
export const PHONE_INPUT = {
  type: 'tel',
  inputMode: 'tel' as const,
  maxLength: 20,
  placeholder: PHONE_HINT,
};
