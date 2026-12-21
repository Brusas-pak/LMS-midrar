// Keeps the WhatsApp assistant running: calls the LMS's /api/whatsapp/tick again and again.
// Run on the server (or this PC for testing):  node scripts/whatsapp-loop.mjs http://localhost:3011
// It reads WHATSAPP_LOOP_SECRET from .env.local (or the environment). It prints only status lines, never keys.
import fs from 'node:fs';

const base = (process.argv[2] || process.env.LMS_URL || 'http://localhost:3000').replace(/\/$/, '');
let secret = process.env.WHATSAPP_LOOP_SECRET || '';
if (!secret && fs.existsSync('.env.local')) {
  secret = /^WHATSAPP_LOOP_SECRET=(.*)$/m.exec(fs.readFileSync('.env.local', 'utf8'))?.[1]?.trim() || '';
}
if (!secret) {
  console.error('WHATSAPP_LOOP_SECRET is not set.');
  process.exit(1);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let wait = 1000;
let down = 0; // tries in a row that could not reach the LMS
for (;;) {
  try {
    const res = await fetch(`${base}/api/whatsapp/tick`, { method: 'POST', headers: { 'x-loop-secret': secret }, signal: AbortSignal.timeout(70_000) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.ok) {
      console.log(new Date().toISOString(), 'not ok', res.status, j.error || '');
      wait = Math.min(wait * 2, 60_000); // WhatsApp allows 15 polls a minute: back off on errors
    } else {
      if (j.handled) console.log(new Date().toISOString(), 'handled', j.handled);
      wait = 1000;
    }
    down = 0;
  } catch (e) {
    console.log(new Date().toISOString(), 'error', String(e?.message || e).slice(0, 120));
    // The LMS itself is down: stop, so scripts/start-assistant.ps1 can start it again.
    if (++down >= 6) process.exit(3);
    wait = Math.min(wait * 2, 60_000);
  }
  await sleep(wait);
}
