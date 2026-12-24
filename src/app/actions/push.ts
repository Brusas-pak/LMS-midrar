'use server';

import { requireUser } from '@/lib/auth';
import { audit } from '@/lib/db';
import { cleanSubscription, disableSubscription, notify, pushConfigured, saveAppToken, saveSubscription } from '@/lib/push';
import { fcmConfigured, FCM_TOKEN } from '@/lib/fcm';
import { hit, waitText } from '@/lib/rateLimit';
import { deviceId } from '@/lib/securityLog';

type Res = { ok: boolean; error?: string };

/** Turns phone notifications on for this device. The account always comes from the session. */
export async function subscribePush(raw: unknown, device: string): Promise<Res> {
  const user = await requireUser();
  if (!pushConfigured()) return { ok: false, error: 'Phone notifications are not set up on this site yet.' };
  const v = await hit('push', user.id);
  if (!v.ok) return { ok: false, error: waitText(v.retryAfter) };
  const sub = cleanSubscription(raw);
  if (!sub) return { ok: false, error: 'This browser sent something we cannot use. Try Chrome or Safari.' };
  const dev = await deviceId();
  if (!dev) return { ok: false, error: 'Please sign in again on this device, then turn notifications on.' };
  await saveSubscription(user.id, sub, typeof device === 'string' ? device.replace(/[^\w .,;:()/-]/g, '').slice(0, 200) : '', dev);
  await audit(user.id, 'push_on', 'push_subscription', null, {});
  await notify([user.id], { title: 'Notifications are on', body: 'You will get your class, exam and result reminders here.', url: '/dashboard', tag: 'welcome' });
  return { ok: true };
}

/** The Android app reports its Firebase token (each time it opens). The account always comes from the session. */
export async function saveAppPush(token: string): Promise<Res> {
  const user = await requireUser();
  if (!fcmConfigured()) return { ok: false };
  if (typeof token !== 'string' || !FCM_TOKEN.test(token)) return { ok: false };
  const v = await hit('push', user.id);
  if (!v.ok) return { ok: false };
  const dev = await deviceId();
  if (!dev) return { ok: false };
  if (await saveAppToken(user.id, token, dev)) {
    await audit(user.id, 'push_on', 'push_subscription', null, { app: true });
    await notify([user.id], { title: 'Notifications are on', body: 'You will get your class, exam and result reminders here.', url: '/dashboard', tag: 'welcome' });
  }
  return { ok: true };
}

export async function unsubscribePush(endpoint: string): Promise<Res> {
  const user = await requireUser();
  const v = await hit('push', user.id);
  if (!v.ok) return { ok: false, error: waitText(v.retryAfter) };
  if (typeof endpoint !== 'string' || !endpoint) return { ok: false, error: 'Nothing to turn off.' };
  await disableSubscription(user.id, endpoint);
  await audit(user.id, 'push_off', 'push_subscription', null, {});
  return { ok: true };
}
