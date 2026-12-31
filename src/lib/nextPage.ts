/**
 * The page a student wanted when sign-in came in between (a link in an email, for example). proxy.ts keeps it in a
 * short cookie; the sign-in reads it once. Only the student's own area, never another site.
 */
export const NEXT_COOKIE = 'lms_next';
export const NEXT_SECONDS = 15 * 60;

export function studentPage(value: string | undefined | null): string | null {
  if (!value || value.length > 300) return null;
  return /^\/(dashboard|learn)(\/[A-Za-z0-9_-]+)*(\?[A-Za-z0-9_=&%.-]*)?$/.test(value) ? value : null;
}
