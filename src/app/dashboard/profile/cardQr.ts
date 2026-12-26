import 'server-only';
import QRCode from 'qrcode';
import { cardCodeFor } from '@/lib/card';

/** This student's attendance code, drawn on the server as SVG: it never goes to a third-party QR service. */
export async function cardQr(userId: number) {
  const code = await cardCodeFor(userId);
  const svg = await QRCode.toString(code, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#1d1b19', light: '#ffffff' } });
  return { code, svg };
}
