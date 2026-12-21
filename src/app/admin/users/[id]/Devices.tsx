import { deviceCount } from '@/lib/userDevices';
import { DevicesPanel } from './DeviceButtons';

/** The devices card starts locked: only the count is sent to the page until the admin types their password. */
export async function Devices({ userId, canSignOut }: { userId: number; canSignOut: boolean }) {
  return <DevicesPanel userId={userId} count={await deviceCount(userId)} canSignOut={canSignOut} />;
}
