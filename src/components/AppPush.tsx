'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { saveAppPush } from '@/app/actions/push';

type Handle = { remove: () => void };
type Perm = { receive: string };
type PushPlugin = {
  checkPermissions: () => Promise<Perm>;
  requestPermissions: () => Promise<Perm>;
  register: () => Promise<void>;
  addListener: (event: string, fn: (e: never) => void) => Promise<Handle>;
};
type Cap = { isNativePlatform?: () => boolean; Plugins?: { PushNotifications?: PushPlugin }; registerPlugin?: (name: string) => PushPlugin };

/**
 * Inside our Android app only (the Capacitor bridge is there; on the website this does nothing):
 * asks once for notification permission, sends the device's Firebase token to the server for the
 * signed-in student, and opens the page a tapped notification points to (only a path on this site).
 */
export function AppPush() {
  const router = useRouter();
  useEffect(() => {
    const cap = (window as unknown as { Capacitor?: Cap }).Capacitor;
    if (!cap?.isNativePlatform?.()) return;
    const push = cap.Plugins?.PushNotifications ?? cap.registerPlugin?.('PushNotifications');
    if (!push) return;
    let stopped = false;
    const handles: Handle[] = [];
    (async () => {
      handles.push(
        await push.addListener('registration', (t: { value?: string }) => {
          if (!stopped && typeof t?.value === 'string') saveAppPush(t.value).catch(() => {});
        }),
        await push.addListener('pushNotificationActionPerformed', (a: { notification?: { data?: { url?: unknown } } }) => {
          const url = a?.notification?.data?.url;
          if (typeof url === 'string' && url.startsWith('/') && !url.startsWith('//')) router.push(url);
        })
      );
      let perm = await push.checkPermissions();
      if (perm.receive.startsWith('prompt')) perm = await push.requestPermissions();
      if (perm.receive === 'granted' && !stopped) await push.register();
    })().catch(() => {});
    return () => {
      stopped = true;
      handles.forEach((h) => h.remove());
    };
  }, [router]);
  return null;
}
