# Al Midrar LMS: where the work stands

Al Midrar Institute's own LMS, built to replace the rented Learn360 LMS (lms.almidrar.com).
The owner builds it together with Claude. This file lets a new session, on another Claude account or another computer, carry on.

## Working rules (from the owner)

- Reply briefly, in Roman Urdu.
- Never delete data, files or records without asking first. Ask before changes that touch other parts.
- Never change anything in the live Learn360 LMS.
- No paid outside services: no paid AI API, and not the company's paid Zoom or Bunny accounts. Everything must work free or on the company's own server.
- Production goes on the company's own server. Vercel or Supabase would only ever be a demo.
- Keys live only in `.env.local`, which is never committed. Never print secret values; print key names only.
- Keep student names, emails and other personal data out of docs, commits and chat.
- The owner signs in to sites themselves. The local test accounts in `LOCAL_TEST_ACCOUNTS.md` (gitignored) are for localhost only.
- Big downloads and tools go on drive F, never drive C.
- UI headings use a sans font (Plus Jakarta Sans) with tight tracking, never serif. Urdu text uses Amiri.
- Commit with explicit file paths, never `git add -A`: the owner's own folder `Portals Ex/` sits inside this one.
- After each finished piece: type-check, lint, build, test in the browser as admin and as student, then commit and push to GitHub (`Brusas-pak/LMS-midrar`, branch `main`). Commits must be authored by `Brusas-pak`.
- With every feature, check its security and list the security work briefly in the reply.
- Test every write path locally, then deploy the demo and open it in a browser to check. Never make test accounts on the live demo.
- Items are archived, hidden or switched off, never deleted (no-delete triggers on the tables).

## Stack and how to run

- Next.js 16 (App Router, `cacheComponents` on, middleware in `src/proxy.ts`), React 19, Tailwind v4, TypeScript.
  Read `AGENTS.md`: this Next.js differs from older versions. Request data is read inside `<Suspense>`.
- Database: PGlite (Postgres in a folder) at `.data/pglite`, set up from `db/schema.sql` when the server starts.
  Only one process can open it: stop the dev server before running scripts. If `DATABASE_URL` is set, a real Postgres is used instead.
- Uploaded files: `.data/uploads` (a Bunny storage driver is planned).
- Dev server: `npm run dev -- -p 3010` (configuration `lms-dev` in `.claude/launch.json`).
- Checks: `npx next typegen`, then `npx tsc --noEmit`, `npx eslint src`, `npx next build`.
  On a computer with little free memory build with one worker: `BUILD_CPUS=1 npm run build` (each worker opens its own database).
- Demo data: `node scripts/seed-demo.mjs` (refuses to run against a real database).

## Moving to another computer

GitHub holds the code only. Copy these by hand (USB or a private drive), never through GitHub:

- `.env.local`: the Zoom keys (S2S and SDK), SMTP, `DATA_KEY` (encrypts stored secrets such as extra Zoom accounts; never change it once secrets are stored), and later `LIBRETRANSLATE_URL` and (on the server) `TRUST_PROXY=1`.
- `.data/`: the local database and uploaded files.
- `LOCAL_TEST_ACCOUNTS.md`: the local test logins.

Then run `npm install`.

## What is built

1. **Phase 1–2:** sign in (hashed passwords, sessions as random httpOnly cookies with only a hash kept in the database, login lockout after wrong tries), programs, batches, subjects, sections, files and links, enrollment, the student dashboard and course pages, video watch tracking, the audit log, and no hard deletes (triggers block them).
2. **Phase 3, Zoom live classes:** the Meeting SDK runs inside the site (`public/zoom/meeting.html`) on the owner's free Zoom account. Students wait on our page until the class has started. Attendance comes from our own heartbeat. Not yet tested with a real host starting a class.
3. **Admin:** redesign with an Overview page, full-width pages, sliders (coming soon, welfare initiatives), a welfare initiatives admin, a reminders panel, and batch covers.
4. **Exams** (`src/lib/exam.ts`, `src/app/actions/exams.ts`):
   - All timing is enforced on the server, and the right answers never reach the browser.
   - CSV question import.
   - Results, attempts, and questions that lock once students start.
   - Every question can be in Urdu and English: the translation is stored next to the question and can be edited.
   - Formatting: `**bold**`, size S to XL, RTL/LTR (`src/components/RichText.tsx`, built as React elements, never raw HTML).
   - Auto-translate uses a self-hosted **LibreTranslate** (`src/lib/translate.ts`, `LIBRETRANSLATE_URL`). Without it, the admin types the translation.
5. **Rate limits** (`src/lib/rateLimit.ts`, counters in the `rate_limits` table, so they survive restarts):
   - Limits are per person, never one limit shared by everybody.
   - Sign-in: 5 wrong passwords per email in 10 minutes, and 30 per IP.
   - Exam answers, start and submit; live class join, status and attendance; video progress; file downloads; admin uploads, CSV import and translation.
   - API routes answer 429 with `Retry-After`; server actions return a "please wait" message.
   - IP limits work only behind our own proxy: on the company server set `TRUST_PROXY=1`, with nginx sending `X-Real-IP`. Without that setting the IP header could be forged, so IP limits are skipped.

6. **Certificates** (`src/app/actions/certificates.ts`, `src/components/CertificateCanvas.tsx`, `src/lib/certificateFields.ts`):
   - Admin → Certificates: upload a finished design without the name (JPG/PNG up to 5 MB), drag dots to place name, course, date, verify code and an optional QR, and pick font (handwritten Great Vibes, Amiri serif, sans), size, width and colour. Positions are stored as fractions, so any picture size works.
   - Give to chosen students of a batch (skips anyone who already has it), fix a misspelt name, revoke or make valid again.
   - The certificate is drawn in the browser (so Urdu names join correctly), then wrapped into a PDF with pdf-lib. No server PDF library.
   - Students: header link "Certificates" → `/dashboard/certificates`: download PDF, ask for a printed copy (name, phone, address), cancel while still new. Admin sees the requests with New / Printed / Posted / Cancelled and a note.
   - Public `/verify/[code]` (codes like `AM-XXXX-XXXX`) shows valid, revoked or not found. Only what is printed on the certificate is shown.

7. **Results** (`src/lib/results.ts`, `src/app/actions/results.ts`, `src/components/ResultCard.tsx`), rules taken from the owner's old Exam Portal:
   - A subject's marks are all its exams added up, each counted by the best submitted attempt. Pass = 33% of each subject by default (changeable per batch). Position by total; equal totals share a position. Grade A+ (80%) down to E, F if any subject failed.
   - Admin → Results (or the "Results" button on a batch): master sheet with toppers, failed marks in red, print sheet, each student's card, "Release to students" and "Take back".
   - Students: "My result card" on the course page once released → `/learn/[id]/result`, print or save as PDF from the browser. Only their own card.
   - Email: "Email all" sends each student their marks and a link, through a free Gmail account. Needs `SMTP_USER` (the Gmail address) and `SMTP_PASS` (its App Password) in the server env, and `SITE_URL` (e.g. https://lms.almidrar.com) so links never come from a forged Host header. Every email is logged in `result_emails`. Not yet tested with a real mailbox.
   - Printed-copy requests (addresses, phones) are shown to admins only, not trainers.

8. **Public website (home page like almidrar.com)** (Dec 17–19):
   - Banners, course cards with filters, course pages, Login / Join LMS pills, phone menu, day/night theme (sun/moon), Back button everywhere.
   - Popup of coming-soon batches: shows on every visit to the home page (also when coming back from another page) and again 10 minutes after closing.
   - "Upcoming & ongoing" schedule: picking a row shows that batch with its photo in the big card; the card rotates every 5 s. Past or missing start dates say "Admissions open"; prices show as "Rs 15,000" (`src/lib/price.ts`).
   - Instructors, welfare initiatives, counseling form, world map with arcs and counting numbers, videos, learner reviews (students send stars, words and an optional short video; shown after admin approval; office can download and replace the video, the original is kept).
   - FAQs copied from almidrar.com: 6 on the home page, all on `/faqs`. Terms page identical to almidrar.com.
   - "Verify an official number" (`src/app/VerifyNumber.tsx`): answers with the designation and team (like "Team lead, Admissions team"), never a person; visitors can report fake numbers. Admin: Website → Official numbers.
   - Website settings in admin: home numbers, instructors, counseling, FAQs, numbers.
9. **Accounts and security** (Dec 17–19):
   - Sign up, password reset by email, profile page, help center tickets, invoices and payments.
   - New sign-ups wait for admin approval (Users page: Approve / Reject). Existing users stay approved.
   - Brakes against attacks from many IPs: per-email limits (5 per 10 min, 20 per day), a site-wide login ceiling, 0.7 s delay per wrong password; signup, reset, counseling, verify and report have per-IP plus site-wide limits. On Vercel the IP comes from `x-real-ip`.
   - Trainers see only their own batches and students' names (no contact details), can start classes as host and prepare results.
   - Profile photo for everyone (`src/components/PhotoPicker.tsx`): cut to a 320 px JPEG in the browser (drops GPS/EXIF), `/api/avatar`. Students can see their own and staff photos, never other students'. Logout sits in the avatar menu (staff too: `StaffAccountMenu`).
10. **QR attendance** (`/admin/attendance`, `src/app/actions/qrAttendance.ts`): admin or trainer picks a batch and scans the student card (Profile page; QR plus the printed code) with the camera (jsQR) or types the code. Once a day per student per batch; wrong batch and fake codes are refused. Table `qr_attendance`.
11. **Zoom, more** (`src/lib/zoom.ts`, `src/app/actions/zoomAdmin.ts`, `/admin/settings`):
    - Classes open in the Zoom Workplace app first (`/api/live/[id]/app`), with "Join in the browser" as the fallback.
    - Extra Zoom accounts in System settings: keys checked with Zoom, secret stored encrypted with `DATA_KEY` (`src/lib/secretBox.ts`), never shown again. The class form lets you pick the account.
    - "Record in Zoom cloud" per class (needs a paid Zoom plan); with "Add recordings by themselves" on, finished recordings are added to the section as links. The setting is per site (demo and real site each have their own).
    - Deleting a live class archives it and deletes the meeting in Zoom. The S2S app "LMS Server" now has the scope `meeting:delete:meeting:admin` (added 2026-12-19) and already had `cloud_recording:read:list_recording_files:admin`.
12. **Content tools:** drag to reorder qualifications, courses, batches, subjects, sections and items (`src/components/Sortable.tsx`, `src/app/actions/arrange.ts`); copy a whole section and paste it into any batch (files are shared, exams come hidden, live classes are left out).

13. **Live classes, one device and staff view** (tested 2026-12-19 after a PC restart):
    - One device per student per class: the first device holds the class; another device sees "This class is already open on another device" with "Use this device" (at most 3 moves per class, then "ask the office"). A class open in the portal on the old device closes itself within 30 s; closing the page frees the class at once. A Zoom app on the old device cannot be closed by us (that needs Zoom registration, a paid plan). Table `live_devices`, `src/lib/liveDevice.ts`.
    - Staff open live classes inside the staff panel (`/admin/batches/[id]/live/[aid]`), and are sent from student pages (`/learn/...`) to the staff ones, so leaving a class brings them back to the batch.
    - LIVE NOW also shows from our own signal (teacher started from the portal and has not left), because Zoom's meeting status lags. Columns `live_classes.host_started_at` / `host_left_at`.
    - Deleting a live class deletes the meeting in Zoom too (tested with the new scope).
    - Zoom calls get a fresh token once when Zoom says a scope is missing.
    - Each new live class has two switches: "Record in Zoom cloud" and "Upload the recording here by itself" (`live_classes.auto_add_recording`). Only classes with the second switch on get their recording added; the System settings switch only sets where it starts.
    - Students see a live class only on its own day (Pakistan time, or while it runs past midnight): list, dashboard, direct link and join all follow `src/lib/liveToday.ts`. Staff see all.
    - Live class rows in the staff panel: Edit (title, time, length; saved in Zoom with PATCH, scope `meeting:update:meeting:admin` added to the LMS Server app on 2026-12-19, edit tested; if the meeting was deleted in Zoom a new one is made) and Delete, also outside edit mode. No "Start as host" badge. Staff "Open in Zoom Workplace" gets Zoom's start link from `/api/live/[id]/app` and shows a clear message if Zoom no longer has the meeting.
    - Subjects, sections and items can be dragged by admins without pressing Edit content. Single items (not live classes) can be copied and pasted into any section (`copyActivity`, localStorage key `lms.copiedItem`).
    - "Join in the browser" opens the Zoom page (`/zoom/meeting.html`) in its own tab, so Zoom fills the whole window; the tab shows the class name and a video icon (`/zoom/class-icon.svg`). In its own tab the page shows its own messages (another device, left the class with Join again / Close this tab). If pop-ups are blocked it runs inside the portal page as before.

14. **Daily schedule assistant** (2026-12-20; paste, change, cancel and notices tested locally with real Zoom calls):
    - Staff panel > **Daily schedule** (`/admin/schedule`, admins only): paste the office's WhatsApp messages as they are. `src/lib/scheduleParse.ts` reads them without AI (course, (Sem-II), "Class Notification" / "Revised Timetable" / "Kindly Note" cancelled or not live, Topic, Session #, Date "(19-Dec-26)", Time "07:30 PM (PST)", Instructor). Instructor names are shown, never stored.
    - `src/lib/scheduleCore.ts` proposes one line per class: the batch (closest course name first, then semester, published, running on that date, newest), the subject (loose name match), the class name "Session #04 (19 Dec 26)", 120 min, recording switches and Zoom account. A class that already exists is skipped; a revised time or the same session moves the class (Zoom PATCH); "cancelled" / "not held live" removes today's class (deleted in Zoom too). Nothing changes until the admin presses Confirm; the server checks every line again (batch, subject in that batch, class in that batch).
    - Notices: table `notices` (no delete, hidden by archiving), shown to that batch's students on the dashboard and course page until the end of the day (`src/components/Notices.tsx`), and once as a popup (`NoticePopup`, localStorage `lms.seenNotices`). Admins hide them on the schedule page.
    - Admins get a "Today's classes" popup once a day on the first staff page they open (`src/app/admin/MorningCheck.tsx`, localStorage `lms.morningSeen`).
    - Live class work moved to `src/lib/liveCore.ts` (server-only, not callable from a browser): the staff panel's server actions and the schedule/WhatsApp code share it.
    - **WhatsApp assistant (linked and answering locally, 2026-12-20):** WhatsApp's own free "Agents" beta (Settings > Agents; manual "WhatsApp Agent Platform Developer Manual", API `https://api.whatsapp.com/agent/v1`, long-poll `/updates`, send `/messages`, 12 sends and 15 polls a minute; the agent can talk only to its creator; its chat is NOT end-to-end encrypted, so it never sends student data). Code: `src/lib/whatsapp.ts`, `src/lib/whatsappAgent.ts`, route `POST /api/whatsapp/tick` (404 unless header `x-loop-secret` matches `WHATSAPP_LOOP_SECRET`), loop `node scripts/whatsapp-loop.mjs <LMS URL>` (run it on the server, one copy only). Link in System settings > WhatsApp assistant (one-time 6-digit code, 15 minutes, only its hash kept). Commands: paste a schedule, then *yes* / *no* / *skip 2,3*; *today*; it sends today's classes after 8 AM and a reminder 45 minutes before each class. Keys `WHATSAPP_AGENT_TOKEN`, `WHATSAPP_LOOP_SECRET` (local `.env.local` only so far). The key must be on one line in `.env.local` (a key broken over lines gives "Invalid or missing Authorization Bearer token").
    - **Real LMS names (local only):** `scripts/import-real-structure.mjs <file>` loads the old LMS's qualifications, courses, batches, subjects and section folders (names only, folders empty, no students or files) into the local PGlite; it archives what was there (never deletes) and runs once (audit_log action `import`). The file was read from lms.almidrar.com's own API in the owner's logged-in browser, read-only (8 qualifications, 52 courses, 152 batches, 434 subjects, 2197 folders); it is kept in the gitignored `.data/import/real-lms-structure.txt`. Loaded on the demo too on 2026-12-20 (`--demo` reads DATABASE_URL from `.env.demo.local`; it first saved the demo's old rows to `.data/import/demo-backup-*.json`; the old demo batches are archived). On a new PC: copy `.data/import/` across, or read the names again from lms.almidrar.com.
15. **Phone fields like the LoR site** (2026-12-20): `src/components/PhoneInput.tsx` (country picker, digits stop when the number is full, lengths per country in `lib/phone.ts` DIAL_COUNTRIES) on sign-up, student profile, counseling, admin add user and admin user profile. The form still sends one `phone` field ("+92 3001234567"); the server's normalizePhone checks it again. `usePhoneCheck` reads the whole number from the input's `data-full`.
16. **Upcoming class timer** (2026-12-20): the student dashboard's Reminders > Upcoming shows "Starts in m:ss" (`src/components/StartsIn.tsx`); at zero the page refreshes so the class moves to Current with Join.
17. **/verify page** (2026-12-20): the footer's "Check a certificate" link went to a 404; `/verify` now asks for the code and opens `/verify/<code>`.
18. **Schedule v2** (2026-12-20):
   - **Glass bubble popups** (`components/GlassDialog.tsx`, `.bubble-in` in globals.css; motion off with reduced-motion). Admins see "Today's schedule is not sent yet" on every visit (sessionStorage "Later" per tab) until the schedule is sent from the LMS or WhatsApp, or a class for today was made today.
   - **Day log** `lib/scheduleLog.ts` (app_settings `schedule_log`, today only): runPlan(adminId, rows, via) records LMS/WhatsApp runs; the Daily schedule page shows "Today's schedule" with pills. Lines hold subject/batch/time only, no student or teacher names.
   - **Short student reminders** `lib/noticeText.ts`: notices have `kind` (new/moved/cancelled/not_live/note), `subject`, `at`. Text is made automatically ("Grammar class today will not be live…") unless the admin writes their own; "Remind the students" tick per line. Shown as `NoticeCard` cards + glass popup once.
   - **Batch memory**: app_settings `schedule_batches` keeps the last batch used per course; messages without a batch number pick it (unless ended). Published + running batches still score higher.
   - **Roman Urdu words** `lib/scheduleWords.ts` (pure, tested with jiti): yes/no/today/skip words (theek hai, rehne do, aaj, 2 hata do) and Zoom per class: "Sem 2 ki dono classes Zoom 2 se, baqi main Zoom se", "Hadith ki 8 baje wali class zoom 3 se", "line 3 zoom 2 se". Works on WhatsApp (while a plan waits) and in the "Tell it in your words" box. WhatsApp replies now name the batch and say where the class went; the ⚠ line explains itself.
   - **Zoom accounts: super admin only** at `/admin/zoom` (opens in a new tab from Settings). `users.super_admin` seeded once to the first admin (marker `super_admin_seeded`; first-admin setup also sets it). Second password (scrypt, app_settings `zoom_vault`, must differ from sign-in, 10+ chars) gives a 15-min httpOnly, sameSite=strict cookie on path /admin/zoom, HMAC-signed with DATA_KEY + the vault hash (changing it ends every pass). 5 wrong tries / 15 min (`zoomVault` rule), every try audited. add/setActive need super admin + open vault. Other admins see only account names. Forgotten vault password: reset by script only (clear `zoom_vault` in app_settings).
   - Admin list (no passwords) in the git-ignored `ADMIN_ACCOUNTS.md`.
19. **WhatsApp orders in plain words + reply/tag** (2026-12-21):
   - `lib/agentCommands.ts` (pure, tested with jiti): `parseCommand` reads cancel/delete ("hata do", "nahi hogi", "delete kar do") and move ("time 9 kar do", "saade 8", "raat 9:30", "30 min late", "aadha ghanta pehle", "kal 9 baje kar do"); "8 baje wali" / "kal wali" / "batch 12" / subject words name the class (spelling slips ok, similarity ≥ 0.6); a name that fits no class is refused, never swapped for another class. "students ko mat batao" = no reminder.
   - Reply/tag: `Inbound.context.id` (or `message_id`). State keeps `refs` (sent/received message id → class ids, last 200, ids only) and `recent` (for "ye wali"). The yes-answer, *aaj* list, morning list and ⏰ reminders all record their classes, so replying "ye wala delete kar do" / "time 9 kar do" to them works. Several matches → numbered list, "sirf 1" / "dono" picks. Everything still waits for *yes*; runPlan checks again; time change updates the same Zoom meeting (link stays), cancel deletes it in Zoom.
   - The WhatsApp Agents API's exact reply field is not documented to us: `context.id`/`message_id` (Cloud API shape) is assumed; if the real chat sends something else, the agent says it does not know the class and the plain-words way still works.
   - `WHATSAPP_AGENT_BASE` (localhost only) points the agent at a fake WhatsApp for tests.
   - Always on (this PC): `scripts/install-autostart.ps1` (once) makes a Task Scheduler task "Al Midrar LMS assistant" that runs `scripts/start-assistant.ps1` at sign-in: starts the LMS on 3011 if down, runs the loop, restarts both if they stop (the loop exits after 6 failed tries so the LMS is started again). Logs in git-ignored `logs/`. Linking with the 6-digit code is once only; the link stays in the database. On the company server use the same idea (pm2 / systemd).
20. **Hover details, tab animation, IDs** (2026-12-21):
   - Course Management: resting the pointer on a course or batch shows a small card after ~0.45 s (`components/HoverDetails.tsx`, fixed layer so scrolling columns do not cut it; also on keyboard focus). Course: batches (published), running now, students, newest batch. Batch: status, dates, running/ended, subjects, students (counts only).
   - Batch page: switching subjects settles the new sections in with a very light bounce (`.settle-in`, cards one after another) and the chosen tab pops (`.tab-pop`); off under reduced motion.
   - IDs: every content item shows `C-<id>` and every section `SE-<id>` (click to copy, `components/IdChip.tsx`; these are the database ids). `/admin/find?q=C-425` (box on Course Management) opens the batch, subject and section and highlights the item (`#c-<id>`, `?open=<section>`); also SE-, S-, B-, CR-. Archived items are still found: it says what it was (title, batch, date, file name) so it can be restored. Trainers only find items in their own batches.
21. **Batch activity report** (2026-12-21), `/admin/batches/<id>/report` ("Activity report" button on the batch page; admins and the batch's trainers). Built from the owner's factpedia's-attendance-analyst app, but from the LMS's own data instead of uploaded CSVs and without Gemini:
   - Per class and student: Live + recording / Live only / Recording only / No activity (`lib/activityReport.ts` server-only, `lib/activityStats.ts` pure, tested with jiti). Live = `live_attendance` ≥ 5 min (or ¼ of a short class) or opened in the Zoom app (no minutes there); recording = `watch_progress` on the class's `recording_activity_id` ≥ 5 min (or ¼) or completed; students enrolled after a class are not counted for it.
   - Filters: this week (Mon–Sun), this month, whole batch, custom dates; subject. Tiles, donut, by subject, week by week, class by class (plain SVG, `report/charts.tsx`), class table (click a class: names per group + "Excel for this class"), student table with filters/search, at-risk (came ≤ N classes).
   - Export: Excel (Summary, Charts as pictures, Classes, Students, Class by class, Weekly, At risk), PNG per chart, Print/PDF (`.print-area`). Excel is written by our own `lib/xlsx.ts` on fflate (exceljs was tried and dropped: its unzipper has a high-severity advisory). Text cells are inline strings, never formulas. Every download is audited (`export`/`batch`) and rate-limited (`reportExport` 30/10 min).
   - Phone numbers (as in the analyst app) in the student table, class lists and every Excel sheet, so staff can reach at-risk students; a WhatsApp button (wa.me) shows only for full +country numbers. Email and phone are shown to admins only; trainers get names only (blanked on the server in `report/page.tsx`).
   - Batch ID chip `B-<id>` on the batch page and the report.
22. **jsonb fix** (2026-12-21): with postgres.js (demo/Supabase, company server) `$1::jsonb` + `JSON.stringify` stored a JSON *string*; PGlite did not. All such parameters are now `$1::text::jsonb`. This broke the Zoom page password on the demo (it never saved as an object); the demo's `zoom_vault` row was repaired in place (string → object, nothing deleted). Exams/certificates/WhatsApp state/schedule log used the same pattern and would have broken on Postgres too.
23. **Devices, security log and the hidden security room** (2026-12-21):
   - Every sign-in session stores its device (`sessions.info`, `device_id`, `last_seen`, `last_ip`; refreshed every 5 min). Device = User-Agent + client hints (`Accept-CH` in next.config) + a hidden field the sign-in form adds on send (screen, time zone, language, cores, memory, touch, network type: `components/ClientInfoField.tsx`). Place (city, region, country, postal, lat/long) comes only from Vercel's `x-vercel-ip-*` headers; on the company server add a GeoIP lookup in nginx or a local GeoLite2 file if wanted. A random `lms_device` httpOnly cookie (2 years) recognises the same browser. Wi-Fi name, private IP and MAC address cannot be read by any website.
   - `security_log` (`lib/securityLog.ts`): sign-ins, new device, wrong password (with the email tried), blocked tries (once per 10 min per IP+email), sign-out, signed out by admin, password changed, IP changed mid-session, wrong second password, room opened/exported. Rows cannot be updated or deleted (trigger), and a trigger hash-chains every row; the room re-checks the chain on every visit.
   - User profile (any admin): "Signed-in devices" starts locked (only the count reaches the page); the eye button asks the admin's own sign-in password (`revealDevices`, 5 wrong per 15 min, logged as devices_viewed / reveal_wrong) and shows the list in that page only, so leaving or reloading locks it again. It shows place, IP, last active, "Live class now" (live joins store the device) and Sign out / Sign out all. Another admin's devices: super admin only.
   - Hidden room `/admin/basement`: 404 for everyone but the super admin, then the same second password as the Zoom page (own 15-minute cookie, path-limited). Door: the super admin types the door code (set on the Zoom page, scrypt hash in `app_settings.secret_door`) into Course Management's Find by ID box, which now posts to a server action (`actions/find.ts`) so nothing typed lands in the URL. Room: filters, tiles, watch lists (IPs and emails with wrong passwords, accounts from several countries), everyone signed in now (sign out), the log, Excel (this week / this month / filter).
24. **Bulk upload and exports for billing** (2026-12-21), Users page:
   - "Bulk upload users": Excel template with a "How to fill" sheet, hover help on every column (`lib/bulkUsers.ts`). The file is read in the browser (`lib/xlsxRead.ts`, zip-bomb limit 30 MB unpacked), sent 100 rows at a time to `actions/bulkUsers.ts`, which checks every row again. Never makes admins; existing emails are only enrolled; no password = none works until "Forgot password". Result sheet per row.
   - "Export (Excel)": active students in a month (signed in, joined a class, watched, or started an exam: for per-user billing), all enrollments, all users. Admins only, audited, rate-limited (`/admin/users/export`).
   - WhatsApp agent: the Agents API has no webhook (long-poll only), so a message cannot wake the site; something must call `/api/whatsapp/tick` every minute (company server loop, or cron-job.org on the demo).

25. **Security log fixes + going live (2026-12-21).** Chain now links in write order (`security_log_tail`), so requests at the same moment no longer show a false "log was changed". `chainCheck` checks each hash, each link, and walks back from the tail. A network change is logged once per session refresh (UPDATE ... RETURNING). Room search also filters "Signed in right now". WhatsApp agent on the demo runs from cron-job.org every minute (`/api/whatsapp/tick?wait=5`, header x-loop-secret). Going live: see PRODUCTION_CHECKLIST.md. Zoom page and room go back to /admin the moment their pass ends or Lock now is pressed (`LockButton seconds`, checks the end time on wake too). The Find box shows IDs as typed and anything else as dots (`FindInput`, -webkit-text-security), so the door code is not readable on screen. Slow-loading fix: `migrate()` re-runs the schema only when schema_meta is missing (42P01), never on a connection error, and runs it with lock_timeout 3s, so it can no longer make every page queue behind it.

26. **Owner's list, 2026-12-21.** (a) Zoom link starts 15 min before the class, 30 for a batch's first class (`live_classes.lead_min`); join opens exactly then, even if the teacher starts early (`classStatus` looks up the lead). (b) Live classes red for admin, trainer, student; overview shows course · batch. (c) Students: signed in on at most N devices (System settings > Student devices, default 2; `lib/limits.ts`), same browser re-signing replaces its own session; a class open in the Zoom app moves to another device once only. (d) Students cannot change or reset their own password: profile "Ask for a new password" and Forgot password both make a `password_requests` row; an admin approves on Users (emails a 24 h link) or rejects. A reset or change to the same password is refused. (e) Super admin hidden from other admins (Users list, profile, users export). (f) Student reminders show only on their own day (PKT). (g) Video reviews play muted on screen, tap for sound. (h) reCAPTCHA v2 on login, sign-up, forgot: off until NEXT_PUBLIC_RECAPTCHA_SITE_KEY and RECAPTCHA_SECRET are set. (i) WhatsApp settings wording: Connected / Not connected, "Connect my WhatsApp".

27. **2026-12-22.** (a) A class whose join is open (start − lead to end) cannot have its time moved (web and WhatsApp); title and length still can. (b) Student dashboard: from 768 px (tablets, phones in "desktop site" mode) Reminders sit in a side column; course, coming-soon and welfare cards share one size (grid `repeat(auto-fill,minmax(min(100%,15rem),17rem))`, slider cards `min(17rem,80vw)`), no breakpoints; sliders start moving again 8 s after a touch. (c) WhatsApp assistant answers in Roman Urdu; shared LMS texts are turned into Roman Urdu only on the way out (`roman()` in whatsappAgent.ts), the website stays English.

28. **2026-12-22.** Student pages up to 1440 px wide (`StudentShell` main). Class notices sit under the greeting with a gap; one notice fills the row, several share it (`auto-fit` grid in `Notices.tsx`).

29. **2026-12-22.** Enrollments export (Users > Export) is one row per enrollment like the old LMS's, with more: account state, course and batch ids, batch status, Allowed/Expired/Blocked, enrolled at/by (Sign-up self or the admin), last change at/by (audit log), billed/paid/fees state from invoices, last sign-in, and a Summary sheet. Super admin hidden from other admins here too. "Bulk upload users" button now sits under Export in the header; the panel still opens below.

30. **2026-12-22.** Demo stalls fixed: with `prepare: false` a query is sent in two steps; a Vercel function frozen between them left Supavisor server connections stuck (`active` / `ClientRead`) until all 15 were gone and every save waited 60 s (ECHECKOUTTIMEOUT). `schema.sql` now schedules a pg_cron job (only where pg_cron exists) that ends pooler connections stuck like that for over 45 s. Admin sidebar hides with a small button inside it (next to the logo) and comes back with a header button shown only while it is hidden (slides left, kept per browser in `localStorage.nav`, applied before paint). Overview live-class rows open their batch.

31. **2026-12-22.** pg_cron turned on in the demo DB (user OK); job `lms_end_stuck_pooler_connections` runs every minute and succeeds. Question edit/archive buttons (and tree/section icon rows) no longer stretch to the row height, so the hover is a small square.

32. **2026-12-22.** Printed certificate request: "Use my current location" (same as the LoR portal). Browser location, OpenStreetMap fills address/city/country where empty (only the two numbers are sent there), the pin is saved as `certificate_requests.lat/lng` (numbers, range-checked on the server) and admin sees "Student's location on map".

33. **2026-12-22.** Certificates admin: smaller template cards (auto-fill grid, 13–15rem), "New template" always opens empty and is emptied after Create/Cancel (state survived back-navigation before), and `ImageUpload` takes drag and drop everywhere it is used (type checked on the client, again on the server).

34. **2026-12-22.** Student reminders and course flow.
    - Dashboard Reminders has a "For you" part: certificate issued in the last 30 days ("Get your certificate"), printed copy posted (tracking number), course access ended ("Ask for more time"), and a course ending within 14 days or ended in the last 60 ("How to get an LoR", `/dashboard/lor`, steps plus a link to the LoR portal until LoR moves into the LMS).
    - More time: `access_requests` (one open ask per student and batch, no deletes). The student asks from the expired card (only when that enrollment really expired; 5 per hour). Admins see "Students asking for more time" on Users, pick the new last day (today to 3 years) and approve, which sets `enrollments.expires_at`; or decline. Both audited.
    - Watch in order: `batches.in_order` (checkbox in the batch form). In each subject a recording opens only after the earlier ones are `completed` (90%). Enforced in `openableActivity` (`waitsForEarlier`), so the page, the file and the progress API all refuse; the list shows a lock and the watch page says which one to finish first.
    - `activities.duration_sec` keeps the longest length any player reported (staff previews too); completion uses the larger of that and the student's own, so a faked short length cannot finish a video once its real length is known.
    - Printed copies: each request shows its next step. "Open certificate and postal label" (`/admin/certificates/requests/{id}`) prints the PDF with the issued name (warns when the asked name differs or the certificate was revoked) and a label; then Mark as printed, then courier and tracking number and Mark as posted. The steps show the current status and a "Saved: now …" line after each click (Back to new looked like it did nothing before, because the next button appears in the same place).
    - `LocationButton` is shared by the printed copy form and the profile (profile only fills city and country, no position is kept), with "If your browser asks, please press Allow" and a clear message when location is blocked.

35. **2026-12-22.** "Enroll in courses" on a user's profile shows only Published and Coming soon batches by default (staff enrol early in a coming-soon batch and publish it on the day); "Include private and drafts" shows the rest. Sorted by course A–Z, then newest batch number first (numeric sort, so #28 comes before #9).

36. **2026-12-22.** Exam and result reminders (`src/lib/studentNotes.ts`). Dashboard "For you" and the course page (above the subject tabs, so exams in other subjects show too) list exams open now and not yet taken, or opening within 7 days, and "Your result is out" for 30 days after a result is released (links to the result card). Results board: an Email button per student (after release, when email is set up). Rule kept from now on: every student-facing event gets a reminder.

37. **2026-12-22.** LoR moved into the LMS (`src/lib/lor.ts`, tables `lor_requests`, `lor_history`, `lor_disputes`, all no-delete). Student: `/dashboard/lor` form (course picked from their own enrollments; name, phone, city prefilled; location button), steps bar, "Join viva", withdraw, one dispute within 14 days. Admin: sidebar "LoR requests" (`/admin/lor`, `/admin/lor/[id]`) with the student's record in that course (live attendance, recordings, exams, result), viva set/move/cancel (a real Zoom meeting made like a class: 15 min early, waiting room, account picker), approve / not approve with a note, dispute answer, full history. The Zoom link is fetched only when joining (`POST /api/lor/[id]/viva`): students get the join link from 15 min before, only for their own request; admins get a fresh start link. Reminders on the dashboard and course page for every step, and an email for each step. The Supabase RLS lock block moved to the end of schema.sql so later tables get it too. Still to come: letter designs/signatures/one-time download inside the LMS, and importing old portal requests (old portal stays for tracking those).

38. **2026-12-22.** Flashcards (`src/lib/flashcards.ts`, tables `flashcards` and `flashcard_progress`, no-delete; cards are hidden, not deleted). A deck per subject: admins and the batch's trainers manage it at `/admin/batches/[id]/cards` (one card, or many as "question | answer" lines, edit, hide; "Flashcards" button on the batch page). Students study at `/learn/[id]/cards?subject=` (tap to flip, "Review again" comes back at the end of the round and in 10 minutes, "I know it" moves up a box: 1, 3, 7, 14, 30 days). Reminders: dashboard "N flashcards to review" and a deck card on the course page.

39. **2026-12-22.** Written answers in exams. Two new question types, "Short answer" (up to 1000 characters) and "Long answer" (up to 8000), with an optional model answer that only staff see (`exam_questions.model_answer`). Students type in a box that saves itself 1.5 s after they stop and when they submit. On submit the options are marked at once; written answers wait (`exam_attempts.needs_marking`; a blank one gets 0 straight away). Staff mark at `/admin/exams/[id]/marking` (button "Mark written answers · N waiting" on the exam page; trainers only for batches they teach; whole numbers 0 to the question's marks, checked on the server; `written` keeps the marks per question; audited as `mark`). Until marked the student sees "Being marked" and the batch result leaves that attempt out. Reminder: dashboard "Your written answers are marked" for 7 days.

40. **2026-12-22.** Dashboard Zoom status: when Next stops a prerender it cancels the Zoom status fetch; `zoomStarted` in `src/lib/live.ts` now hands that cancel (`digest HANGING_PROMISE_REJECTION`) back to React instead of logging it, and does not cache "not started" from a cancelled call.

## Next steps (in order)

0. Queued: test the WhatsApp assistant on the real names (local), mobile app with push reminders, blogs, services pages; the owner has more items.
1. Install LibreTranslate on drive F only (`F:\libretranslate`, a Python 3.11 venv, with the pip cache, TMP and the Argos models also on F), then test Urdu ⇄ English. The first install attempt was stopped halfway.
2. Vercel demo is live at https://almidrar-lms.vercel.app (project `almidrar-lms`, own free Supabase project, private bucket `lms`). Keys for it sit in the gitignored `.env.demo.local` (including `SETUP_CODE` for the first admin at /setup). Redeploy with `npx vercel --prod --yes` (commits must be authored by Brusas-pak or the deploy is blocked); `.vercelignore` uploads only src, public, db and config.
3. Test result emails with the institute's Gmail App Password (SMTP_USER / SMTP_PASS in .env.local).
4. Admin dashboard charts: enrollment, live attendance against recording views, students at risk.
5. Later: Bunny storage, a mobile app, merging LoR into the LMS.

Reference plans: `LMS-clone-plan.md` and `LMS-admin-crawl.md` in the owner's `Lor midrar` folder.
