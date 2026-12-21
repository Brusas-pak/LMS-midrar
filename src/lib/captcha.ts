import 'server-only';

/**
 * Google reCAPTCHA v2 ("I'm not a robot") on sign-in, sign-up and forgot password. Off until both keys are set:
 * NEXT_PUBLIC_RECAPTCHA_SITE_KEY (public, shown in the page) and RECAPTCHA_SECRET (server only).
 */
export const captchaOn = () => Boolean(process.env.RECAPTCHA_SECRET?.trim() && process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY?.trim());

export async function captchaPassed(form: FormData, ip: string | null): Promise<boolean> {
  if (!captchaOn()) return true;
  const token = String(form.get('g-recaptcha-response') || '');
  if (!token || token.length > 4000) return false;
  try {
    const body = new URLSearchParams({ secret: process.env.RECAPTCHA_SECRET!.trim(), response: token });
    if (ip) body.set('remoteip', ip);
    const r = await fetch('https://www.google.com/recaptcha/api/siteverify', { method: 'POST', body, signal: AbortSignal.timeout(8000), cache: 'no-store' });
    const j = (await r.json()) as { success?: boolean };
    return j.success === true;
  } catch {
    // Google did not answer: let the person through; the rate limits still apply.
    return true;
  }
}
