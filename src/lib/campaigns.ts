import 'server-only';
import { query } from '@/lib/db';
import { cardOf, type CampaignCard } from '@/lib/campaign';

/** SQL: switched on, and not past its last day (Pakistan date). */
export const CAMPAIGN_ON = `visible AND NOT archived AND (show_until IS NULL OR show_until >= (now() AT TIME ZONE 'Asia/Karachi')::date)`;

/** The campaigns the public sees now. */
export async function openCampaigns(): Promise<CampaignCard[]> {
  return (await query<{ id: string; title: string; image_key: string | null; data: unknown }>(`SELECT id, title, image_key, data FROM campaigns WHERE ${CAMPAIGN_ON} ORDER BY sort, id DESC LIMIT 8`)).map(cardOf);
}
