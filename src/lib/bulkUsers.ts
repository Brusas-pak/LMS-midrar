import { normalizePhone } from '@/lib/phone';

/** The bulk upload sheet: one row per person. Shared by the template, the page's help and the server's checks. */
export const BULK_COLUMNS = [
  { key: 'name', head: 'Full name', need: true, help: 'The name as it should appear on certificates. Up to 120 characters.', example: 'Ahmad Raza' },
  { key: 'email', head: 'Email', need: true, help: 'One account per email. If the email already has an account, no new one is made; the person is only added to the batch.', example: 'ahmad.raza@example.com' },
  { key: 'phone', head: 'WhatsApp number', need: false, help: 'Any usual form: 0300 1234567, 3001234567, +92 300 1234567, or +44 … for other countries. Pakistani numbers must be mobile.', example: '0300 1234567' },
  { key: 'city', head: 'City', need: false, help: 'Optional. Up to 60 characters.', example: 'Lahore' },
  { key: 'country', head: 'Country', need: false, help: 'Optional. Up to 60 characters.', example: 'Pakistan' },
  { key: 'role', head: 'Role', need: false, help: 'student (the default when empty) or trainer. Admins cannot be added in bulk.', example: 'student' },
  { key: 'batch', head: 'Batch ID', need: false, help: 'Optional. The batch to enrol them in, as shown on the batch page: B-139 or 139.', example: 'B-139' },
  { key: 'password', head: 'Password', need: false, help: 'Optional, and better left empty: the person then sets their own with "Forgot password" on the sign-in page. If given: 8+ characters with letters and numbers.', example: '' },
] as const;

export type BulkKey = (typeof BULK_COLUMNS)[number]['key'];
export type BulkRow = { line: number; name: string; email: string; phone: string; city: string; country: string; role: 'student' | 'trainer'; batch: number | null; password: string };
export type BulkIssue = { line: number; problem: string };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
const ALIASES: Record<string, BulkKey> = {
  fullname: 'name', name: 'name', studentname: 'name',
  email: 'email', emailaddress: 'email',
  whatsappnumber: 'phone', whatsapp: 'phone', phone: 'phone', phonenumber: 'phone', mobile: 'phone',
  city: 'city', country: 'country', role: 'role',
  batchid: 'batch', batch: 'batch',
  password: 'password',
};

/** Finds the header row (the first with Full name and Email) and checks every row after it. */
export function parseBulk(table: string[][]): { rows: BulkRow[]; issues: BulkIssue[]; error?: string } {
  const h = table.findIndex((r) => {
    const keys = r.map((c) => ALIASES[norm(c)]);
    return keys.includes('name') && keys.includes('email');
  });
  if (h < 0) return { rows: [], issues: [], error: 'No header row with "Full name" and "Email" was found. Start from the template.' };
  const map = table[h].map((c) => ALIASES[norm(c)] ?? null);
  const rows: BulkRow[] = [];
  const issues: BulkIssue[] = [];
  const seen = new Set<string>();
  for (let i = h + 1; i < table.length; i++) {
    const line = i + 1;
    const raw: Partial<Record<BulkKey, string>> = {};
    table[i].forEach((c, j) => {
      const k = map[j];
      if (k && !raw[k]) raw[k] = String(c ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
    });
    if (!Object.values(raw).some(Boolean)) continue; // empty line
    const name = (raw.name ?? '').replace(/\s+/g, ' ');
    const email = (raw.email ?? '').toLowerCase();
    const bad = (problem: string) => issues.push({ line, problem });
    if (!name) { bad('Full name is empty.'); continue; }
    if (name.length > 120) { bad('Full name is longer than 120 characters.'); continue; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) { bad(`Email "${email.slice(0, 60)}" does not look right.`); continue; }
    if (/@example\.(com|org)$/.test(email)) { bad('This is the template\'s example row: delete it.'); continue; }
    if (seen.has(email)) { bad(`${email} is in the file twice; only the first is used.`); continue; }
    const phone = normalizePhone(raw.phone ?? '');
    if (phone === null) { bad(`WhatsApp number "${(raw.phone ?? '').slice(0, 30)}" is not a mobile number.`); continue; }
    const r = norm(raw.role ?? '') || 'student';
    if (r !== 'student' && r !== 'trainer') { bad(`Role "${raw.role}" must be student or trainer.`); continue; }
    let batch: number | null = null;
    if (raw.batch) {
      const m = raw.batch.match(/^(?:b\s*-?\s*)?(\d{1,9})$/i);
      if (!m) { bad(`Batch ID "${raw.batch.slice(0, 20)}" should look like B-139.`); continue; }
      batch = Number(m[1]);
    }
    const password = raw.password ?? '';
    if (password && (password.length < 8 || !/[a-z]/i.test(password) || !/\d/.test(password))) { bad('Password needs 8+ characters with letters and numbers (or leave it empty).'); continue; }
    if ((raw.city ?? '').length > 60 || (raw.country ?? '').length > 60) { bad('City or country is longer than 60 characters.'); continue; }
    seen.add(email);
    rows.push({ line, name, email, phone, city: raw.city ?? '', country: raw.country ?? '', role: r, batch, password });
  }
  return { rows, issues };
}
