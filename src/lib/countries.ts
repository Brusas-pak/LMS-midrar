// Countries our students write from: the WhatsApp dialling code, a point to pin on the map,
// and other spellings people type in the "country" box. Add a row here to place a new country.
export type Country = { name: string; dial: string; lat: number; lng: number; aliases?: string[] };

export const COUNTRIES: Country[] = [
  { name: 'Pakistan', dial: '92', lat: 30.4, lng: 69.3, aliases: ['pk', 'pak'] },
  { name: 'United Arab Emirates', dial: '971', lat: 24.4, lng: 54.4, aliases: ['uae', 'dubai', 'abu dhabi', 'emirates', 'sharjah'] },
  { name: 'Saudi Arabia', dial: '966', lat: 24.0, lng: 45.0, aliases: ['ksa', 'saudia', 'riyadh', 'jeddah', 'makkah', 'madinah'] },
  { name: 'Qatar', dial: '974', lat: 25.3, lng: 51.2, aliases: ['doha'] },
  { name: 'Oman', dial: '968', lat: 21.5, lng: 57.0, aliases: ['muscat'] },
  { name: 'Kuwait', dial: '965', lat: 29.3, lng: 47.9 },
  { name: 'Bahrain', dial: '973', lat: 26.0, lng: 50.5 },
  { name: 'United Kingdom', dial: '44', lat: 52.5, lng: -1.5, aliases: ['uk', 'england', 'london', 'britain', 'great britain', 'scotland', 'wales'] },
  { name: 'United States', dial: '1', lat: 39.0, lng: -98.0, aliases: ['usa', 'us', 'america', 'united states of america'] },
  { name: 'Canada', dial: '1', lat: 56.0, lng: -100.0, aliases: ['toronto'] },
  { name: 'Australia', dial: '61', lat: -25.0, lng: 134.0 },
  { name: 'New Zealand', dial: '64', lat: -41.0, lng: 174.0 },
  { name: 'India', dial: '91', lat: 21.0, lng: 78.0 },
  { name: 'Bangladesh', dial: '880', lat: 23.7, lng: 90.4 },
  { name: 'Afghanistan', dial: '93', lat: 34.5, lng: 66.0 },
  { name: 'Iran', dial: '98', lat: 32.0, lng: 53.0 },
  { name: 'Turkey', dial: '90', lat: 39.0, lng: 35.0, aliases: ['turkiye', 'türkiye'] },
  { name: 'Egypt', dial: '20', lat: 26.8, lng: 30.8 },
  { name: 'Malaysia', dial: '60', lat: 3.1, lng: 101.7 },
  { name: 'Indonesia', dial: '62', lat: -2.5, lng: 118.0 },
  { name: 'Singapore', dial: '65', lat: 1.35, lng: 103.8 },
  { name: 'China', dial: '86', lat: 35.0, lng: 103.0 },
  { name: 'Japan', dial: '81', lat: 36.0, lng: 138.0 },
  { name: 'South Africa', dial: '27', lat: -29.0, lng: 25.0 },
  { name: 'Kenya', dial: '254', lat: 0.0, lng: 38.0 },
  { name: 'Nigeria', dial: '234', lat: 9.0, lng: 8.0 },
  { name: 'Germany', dial: '49', lat: 51.0, lng: 10.0 },
  { name: 'France', dial: '33', lat: 46.5, lng: 2.5 },
  { name: 'Italy', dial: '39', lat: 42.8, lng: 12.5 },
  { name: 'Spain', dial: '34', lat: 40.3, lng: -3.7 },
  { name: 'Netherlands', dial: '31', lat: 52.2, lng: 5.3, aliases: ['holland'] },
  { name: 'Belgium', dial: '32', lat: 50.6, lng: 4.6 },
  { name: 'Sweden', dial: '46', lat: 62.0, lng: 15.0 },
  { name: 'Norway', dial: '47', lat: 61.0, lng: 9.0 },
  { name: 'Denmark', dial: '45', lat: 56.0, lng: 9.5 },
  { name: 'Ireland', dial: '353', lat: 53.3, lng: -8.0 },
  { name: 'Iraq', dial: '964', lat: 33.0, lng: 44.0 },
  { name: 'Jordan', dial: '962', lat: 31.0, lng: 36.0 },
  { name: 'Morocco', dial: '212', lat: 32.0, lng: -6.0 },
  { name: 'Sri Lanka', dial: '94', lat: 7.8, lng: 80.7 },
  { name: 'Maldives', dial: '960', lat: 3.2, lng: 73.2 },
  { name: 'Nepal', dial: '977', lat: 28.2, lng: 84.0 },
];

const plain = (s: string) => s.toLowerCase().replace(/[^a-zçğıöşü ]/g, ' ').replace(/\s+/g, ' ').trim();

const BY_NAME = new Map<string, Country>();
for (const c of COUNTRIES) for (const n of [c.name, ...(c.aliases ?? [])]) BY_NAME.set(plain(n), c);

// Longest dialling code first, so +971 is not read as +97x; +1 is shared, the typed country decides.
const BY_DIAL = [...COUNTRIES].sort((a, b) => b.dial.length - a.dial.length);

/** The student's country: the typed country if we know it, otherwise from the WhatsApp number. */
export function countryOf(phone: string, typed: string): Country | null {
  const t = BY_NAME.get(plain(typed ?? ''));
  if (t) return t;
  const digits = /^\+\d+$/.test(phone ?? '') ? phone.slice(1) : '';
  if (!digits) return null;
  return BY_DIAL.find((c) => digits.startsWith(c.dial)) ?? null;
}
