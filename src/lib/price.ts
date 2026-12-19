/** "15000" → "Rs 15,000". Prices the office typed with words or a currency ("$50", "Free") are shown as typed. */
export function formatPrice(p: string | null | undefined) {
  const s = String(p ?? '').trim();
  if (/^\d{1,9}(\.\d{1,2})?$/.test(s)) return `Rs ${Number(s).toLocaleString('en-US')}`;
  return s;
}
