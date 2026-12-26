# Going live on the company server: checklist

No passwords or keys in this file. Real values live only in the server's `.env` and in the
owner's password manager / `ADMIN_ACCOUNTS.md` (this PC, not in git).

## 1. Ask the client (institute) for

| What | Why | Notes |
|---|---|---|
| A Linux server (VPS) with SSH access | Runs the LMS | Ubuntu 24.04, 2 vCPU, 4 GB RAM, 60 GB SSD is enough for ~1000 students. Videos do NOT go here. |
| Domain / subdomain and DNS access | e.g. lms.almidrar.com | We point an A record to the server. |
| Video storage | Recorded lectures | Their Bunny/Vimeo/S3 account, or a bigger disk. Ask what they already pay for. |
| Zoom paid account: Server-to-Server OAuth app + Meeting SDK app | Live classes inside the LMS | Account ID, Client ID, Client Secret (S2S) and SDK Key/Secret. They create the apps in marketplace.zoom.us; we only paste. |
| Email sender | Password resets, results | A Gmail/Workspace address + app password, or their SMTP. |
| WhatsApp agent number | Schedule assistant | Link the agent from System settings; its token goes in `.env`. |
| Who is the super admin | Hidden room, Zoom page | Their own email; they set their own passwords. |
| Backup place | Daily database copy | Another server, Google Drive or S3. |
| Logo / brand files, privacy policy text | Site | Already mostly in place. |

## 2. Settings to put in the server `.env` (names only)

| Name | Note |
|---|---|
| `DATABASE_URL` | Postgres on the same server (or managed). |
| `DATA_KEY` | Copy from the demo exactly. NEVER change it, or saved Zoom keys cannot be opened. |
| `SITE_URL` | `https://lms.almidrar.com` |
| `TRUST_PROXY=1` | Needed behind nginx, or IPs in the security log are empty. |
| `ZOOM_S2S_ACCOUNT_ID`, `ZOOM_S2S_CLIENT_ID`, `ZOOM_S2S_CLIENT_SECRET` | Client's paid Zoom. |
| `ZOOM_SDK_CLIENT_ID`, `ZOOM_SDK_CLIENT_SECRET` | Client's paid Zoom. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | Email. |
| `WHATSAPP_AGENT_TOKEN`, `WHATSAPP_LOOP_SECRET` | New secret for production (32+ random characters). |
| `LIBRETRANSLATE_URL` | Optional, free self-hosted translate. |
| `SETUP_CODE` | Only for first super admin; remove after. |

If the WhatsApp API changes: only `src/lib/whatsapp.ts` changes; then relink from System settings.

## 3. On the server (we do this together)

1. Install Node 22, Postgres 16, nginx, certbot.
2. Clone the repo, `npm ci`, `npm run build`, run with pm2 or systemd.
3. nginx in front, HTTPS by certbot, HSTS on, block direct port 3000.
4. WhatsApp loop: `node scripts/whatsapp-loop.mjs` as a service (no cron-job.org needed there).
5. Move data from the demo (Supabase) with `pg_dump` / `pg_restore`, then check counts.
6. Firewall: only 22 (SSH, key login only), 80, 443.
7. Daily backup with `pg_dump`, keep 14 days, test one restore.
8. Super admin signs in, sets new sign-in password, Zoom page password and door code.
9. Turn off the demo's cron-job.org job and old keys after the switch.

## 4. Later

- 2FA for staff is done (HANDOFF 87). `DATA_KEY` must be copied exactly, or staff codes stop working.
- Uptime check (cron-job.org or UptimeRobot, free) on the home page.
