-- Al Midrar LMS schema. Safe to run many times (everything is IF NOT EXISTS).
-- Rule (same as LoR): nothing is hard-deleted. Rows are archived instead.

CREATE TABLE IF NOT EXISTS users (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name          text        NOT NULL,
  email         text        NOT NULL UNIQUE,
  phone         text        NOT NULL DEFAULT '',
  city          text        NOT NULL DEFAULT '',
  country       text        NOT NULL DEFAULT '',
  role          text        NOT NULL CHECK (role IN ('admin', 'trainer', 'student')),
  password_hash text        NOT NULL,
  active        boolean     NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- Accounts made on the sign-up page wait for the office ('pending'). Accounts that existed before, and
-- accounts the office adds itself, are 'approved'.
ALTER TABLE users ADD COLUMN IF NOT EXISTS approval text NOT NULL DEFAULT 'approved';
ALTER TABLE users ADD COLUMN IF NOT EXISTS approved_by bigint REFERENCES users(id);
ALTER TABLE users ADD COLUMN IF NOT EXISTS approved_at timestamptz;
-- Profile photo (a small square JPEG made in the browser). Older photos stay in storage.
ALTER TABLE users ADD COLUMN IF NOT EXISTS photo_key text;
-- The email is a made-up one (test accounts): never send anything to it, since the address may belong to a stranger
-- who could then set the password. Cleared when an admin writes the real email.
ALTER TABLE users ADD COLUMN IF NOT EXISTS mail_hold boolean NOT NULL DEFAULT false;
-- "Delete" in the Users list: the account is closed (active = false) and leaves every list, but its row stays, because
-- certificates, results and invoices point at it. An admin can bring it back.
ALTER TABLE users ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS deleted_by bigint REFERENCES users(id);
DO $$ BEGIN
  ALTER TABLE users ADD CONSTRAINT users_approval_chk CHECK (approval IN ('pending', 'approved', 'rejected'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS users_pending_idx ON users(created_at) WHERE approval = 'pending';

CREATE TABLE IF NOT EXISTS sessions (
  token_hash text        PRIMARY KEY,
  user_id    bigint      NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);

CREATE TABLE IF NOT EXISTS qualifications (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title      text        NOT NULL,
  sort       integer     NOT NULL DEFAULT 0,
  archived   boolean     NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS courses (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  qualification_id bigint      NOT NULL REFERENCES qualifications(id),
  title            text        NOT NULL,
  sort             integer     NOT NULL DEFAULT 0,
  archived         boolean     NOT NULL DEFAULT false,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS courses_qual_idx ON courses(qualification_id);

CREATE TABLE IF NOT EXISTS batches (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  course_id  bigint      NOT NULL REFERENCES courses(id),
  title      text        NOT NULL,
  status     text        NOT NULL DEFAULT 'draft'
                         CHECK (status IN ('draft', 'published', 'coming_soon', 'private')),
  start_date date,
  end_date   date,
  short_desc text        NOT NULL DEFAULT '',
  sort       integer     NOT NULL DEFAULT 0,
  archived   boolean     NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS batches_course_idx ON batches(course_id);

CREATE TABLE IF NOT EXISTS batch_trainers (
  batch_id bigint NOT NULL REFERENCES batches(id),
  user_id  bigint NOT NULL REFERENCES users(id),
  PRIMARY KEY (batch_id, user_id)
);

CREATE TABLE IF NOT EXISTS subjects (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  batch_id   bigint      NOT NULL REFERENCES batches(id),
  title      text        NOT NULL,
  sort       integer     NOT NULL DEFAULT 0,
  archived   boolean     NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS subjects_batch_idx ON subjects(batch_id);

CREATE TABLE IF NOT EXISTS sections (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  subject_id bigint      NOT NULL REFERENCES subjects(id),
  title      text        NOT NULL,
  sort       integer     NOT NULL DEFAULT 0,
  archived   boolean     NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sections_subject_idx ON sections(subject_id);
-- The office lets the subject's teacher add files and links in this folder.
ALTER TABLE sections ADD COLUMN IF NOT EXISTS teacher_adds boolean NOT NULL DEFAULT false;

-- Items inside a section: files (PDF, image, video, audio, document) and links.
-- Live classes and Zoom recordings join this table in phases 3–4.
CREATE TABLE IF NOT EXISTS activities (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  section_id     bigint      NOT NULL REFERENCES sections(id),
  kind           text        NOT NULL CHECK (kind IN ('pdf', 'image', 'video', 'audio', 'document', 'link')),
  title          text        NOT NULL,
  file_key       text,                    -- where the file sits in storage (never the uploader's file name)
  file_name      text,                    -- original name, only shown to people
  mime           text,
  size_bytes     bigint,
  url            text,                    -- for links
  allow_download boolean     NOT NULL DEFAULT false,
  visible        boolean     NOT NULL DEFAULT true,
  sort           integer     NOT NULL DEFAULT 0,
  archived       boolean     NOT NULL DEFAULT false,
  created_by     bigint      REFERENCES users(id),
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS activities_section_idx ON activities(section_id);

-- Which student may open which batch.
CREATE TABLE IF NOT EXISTS enrollments (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     bigint      NOT NULL REFERENCES users(id),
  batch_id    bigint      NOT NULL REFERENCES batches(id),
  status      text        NOT NULL DEFAULT 'allowed' CHECK (status IN ('allowed', 'blocked')),
  expires_at  date,
  enrolled_by bigint      REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, batch_id)
);
CREATE INDEX IF NOT EXISTS enrollments_batch_idx ON enrollments(batch_id);

-- How much of each video a student really watched (for the "watched recording" report).
CREATE TABLE IF NOT EXISTS watch_progress (
  user_id         bigint      NOT NULL REFERENCES users(id),
  activity_id     bigint      NOT NULL REFERENCES activities(id),
  seconds_watched integer     NOT NULL DEFAULT 0,
  last_position   integer     NOT NULL DEFAULT 0,
  duration_sec    integer     NOT NULL DEFAULT 0,
  completed       boolean     NOT NULL DEFAULT false,
  first_at        timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, activity_id)
);

-- The different pieces of the video this student has seen, in seconds (null = counted before pieces were kept).
ALTER TABLE watch_progress ADD COLUMN IF NOT EXISTS seen int4multirange;
-- The one open player a student may play in at a time: the last one that started.
CREATE TABLE IF NOT EXISTS now_playing (
  user_id     bigint      PRIMARY KEY REFERENCES users(id),
  play        text        NOT NULL CHECK (length(play) = 36),
  activity_id bigint      NOT NULL REFERENCES activities(id),
  at          timestamptz NOT NULL DEFAULT now()
);

-- Item types grow over time; replace the type rule so old databases pick up new kinds.
ALTER TABLE activities DROP CONSTRAINT IF EXISTS activities_kind_check;
ALTER TABLE activities ADD CONSTRAINT activities_kind_check
  CHECK (kind IN ('pdf', 'image', 'video', 'audio', 'document', 'link', 'live', 'exam'));

-- A live Zoom class is an item (kind 'live') in a section.
CREATE TABLE IF NOT EXISTS live_classes (
  activity_id     bigint PRIMARY KEY REFERENCES activities(id),
  zoom_meeting_id text        NOT NULL,
  zoom_passcode   text        NOT NULL DEFAULT '',
  start_at        timestamptz NOT NULL,
  duration_min    integer     NOT NULL CHECK (duration_min BETWEEN 10 AND 600)
);

-- One row per time a student opened the class inside our site; seconds are counted by heartbeats.
CREATE TABLE IF NOT EXISTS live_attendance (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     bigint      NOT NULL REFERENCES users(id),
  activity_id bigint      NOT NULL REFERENCES activities(id),
  joined_at   timestamptz NOT NULL DEFAULT now(),
  last_seen   timestamptz NOT NULL DEFAULT now(),
  left_at     timestamptz,
  seconds     integer     NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS live_attendance_activity_idx ON live_attendance(activity_id, user_id);

-- Cover picture for a batch (shown on cards and the coming-soon slider).
ALTER TABLE batches ADD COLUMN IF NOT EXISTS cover_key text;

-- Welfare initiatives shown as a slider to students (kept apart from courses on purpose).
CREATE TABLE IF NOT EXISTS initiatives (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title      text        NOT NULL,
  summary    text        NOT NULL DEFAULT '',
  details    text        NOT NULL DEFAULT '',
  image_key  text,
  link_url   text,
  visible    boolean     NOT NULL DEFAULT true,
  sort       integer     NOT NULL DEFAULT 0,
  archived   boolean     NOT NULL DEFAULT false,
  created_by bigint      REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- An exam is an item (kind 'exam') in a section. The server alone decides when it opens and when time is up.
CREATE TABLE IF NOT EXISTS exams (
  activity_id  bigint PRIMARY KEY REFERENCES activities(id),
  opens_at     timestamptz NOT NULL,
  closes_at    timestamptz NOT NULL,
  duration_min integer     NOT NULL CHECK (duration_min BETWEEN 1 AND 600),
  pass_percent integer     NOT NULL DEFAULT 50 CHECK (pass_percent BETWEEN 0 AND 100),
  max_attempts integer     NOT NULL DEFAULT 1 CHECK (max_attempts BETWEEN 1 AND 10),
  show_answers boolean     NOT NULL DEFAULT false,
  shuffle      boolean     NOT NULL DEFAULT true,
  CHECK (closes_at > opens_at)
);

-- Questions: 'single' (one right option), 'multi' (all right options must be picked), 'truefalse'.
-- options is a JSON array of strings; correct is a JSON array of option indexes. correct never leaves the server.
CREATE TABLE IF NOT EXISTS exam_questions (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  activity_id bigint      NOT NULL REFERENCES activities(id),
  kind        text        NOT NULL CHECK (kind IN ('single', 'multi', 'truefalse')),
  prompt      text        NOT NULL,
  options     jsonb       NOT NULL,
  correct     jsonb       NOT NULL,
  marks       integer     NOT NULL DEFAULT 1 CHECK (marks BETWEEN 1 AND 100),
  sort        integer     NOT NULL DEFAULT 0,
  archived    boolean     NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS exam_questions_activity_idx ON exam_questions(activity_id);
-- Second language for students: the question as typed (Urdu or English) plus its translation, which the admin can edit.
ALTER TABLE exam_questions ADD COLUMN IF NOT EXISTS prompt_tr  text;
ALTER TABLE exam_questions ADD COLUMN IF NOT EXISTS options_tr jsonb;
-- Look of the question for students: {size: sm|base|lg|xl, dir: auto|rtl|ltr}. Bold is **text** inside the words.
ALTER TABLE exam_questions ADD COLUMN IF NOT EXISTS style jsonb;

-- One row per attempt. deadline is fixed by the server at start: the earlier of start + duration and closes_at.
CREATE TABLE IF NOT EXISTS exam_attempts (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id      bigint      NOT NULL REFERENCES users(id),
  activity_id  bigint      NOT NULL REFERENCES activities(id),
  attempt_no   integer     NOT NULL,
  started_at   timestamptz NOT NULL DEFAULT now(),
  deadline     timestamptz NOT NULL,
  submitted_at timestamptz,
  auto_closed  boolean     NOT NULL DEFAULT false,
  answers      jsonb       NOT NULL DEFAULT '{}'::jsonb,
  question_ids jsonb       NOT NULL DEFAULT '[]'::jsonb,
  score        integer,
  total        integer,
  UNIQUE (user_id, activity_id, attempt_no)
);
CREATE INDEX IF NOT EXISTS exam_attempts_activity_idx ON exam_attempts(activity_id, user_id);

-- The database itself refuses hard deletes on real data (sessions may still be deleted).
CREATE OR REPLACE FUNCTION forbid_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Hard delete is not allowed on %. Archive the row instead.', TG_TABLE_NAME;
END;
$$;
CREATE OR REPLACE TRIGGER users_no_delete          BEFORE DELETE ON users          FOR EACH ROW EXECUTE FUNCTION forbid_delete();
CREATE OR REPLACE TRIGGER qualifications_no_delete BEFORE DELETE ON qualifications FOR EACH ROW EXECUTE FUNCTION forbid_delete();
CREATE OR REPLACE TRIGGER courses_no_delete        BEFORE DELETE ON courses        FOR EACH ROW EXECUTE FUNCTION forbid_delete();
CREATE OR REPLACE TRIGGER batches_no_delete        BEFORE DELETE ON batches        FOR EACH ROW EXECUTE FUNCTION forbid_delete();
CREATE OR REPLACE TRIGGER subjects_no_delete       BEFORE DELETE ON subjects       FOR EACH ROW EXECUTE FUNCTION forbid_delete();
CREATE OR REPLACE TRIGGER sections_no_delete       BEFORE DELETE ON sections       FOR EACH ROW EXECUTE FUNCTION forbid_delete();
CREATE OR REPLACE TRIGGER activities_no_delete     BEFORE DELETE ON activities     FOR EACH ROW EXECUTE FUNCTION forbid_delete();
CREATE OR REPLACE TRIGGER enrollments_no_delete    BEFORE DELETE ON enrollments    FOR EACH ROW EXECUTE FUNCTION forbid_delete();
CREATE OR REPLACE TRIGGER watch_progress_no_delete BEFORE DELETE ON watch_progress FOR EACH ROW EXECUTE FUNCTION forbid_delete();
CREATE OR REPLACE TRIGGER live_classes_no_delete    BEFORE DELETE ON live_classes    FOR EACH ROW EXECUTE FUNCTION forbid_delete();
CREATE OR REPLACE TRIGGER live_attendance_no_delete BEFORE DELETE ON live_attendance FOR EACH ROW EXECUTE FUNCTION forbid_delete();
CREATE OR REPLACE TRIGGER initiatives_no_delete     BEFORE DELETE ON initiatives     FOR EACH ROW EXECUTE FUNCTION forbid_delete();
CREATE OR REPLACE TRIGGER exams_no_delete           BEFORE DELETE ON exams           FOR EACH ROW EXECUTE FUNCTION forbid_delete();
CREATE OR REPLACE TRIGGER exam_questions_no_delete  BEFORE DELETE ON exam_questions  FOR EACH ROW EXECUTE FUNCTION forbid_delete();
CREATE OR REPLACE TRIGGER exam_attempts_no_delete   BEFORE DELETE ON exam_attempts   FOR EACH ROW EXECUTE FUNCTION forbid_delete();

CREATE TABLE IF NOT EXISTS audit_log (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id   bigint REFERENCES users(id),
  action    text        NOT NULL,
  entity    text        NOT NULL,
  entity_id bigint,
  detail    jsonb       NOT NULL DEFAULT '{}'::jsonb,
  at        timestamptz NOT NULL DEFAULT now()
);

-- ── Rate limits: a counter per key (user, email or IP) for a short window ───
-- Short-lived counters, not records: old rows are cleared, so no no-delete trigger here.
CREATE TABLE IF NOT EXISTS rate_limits (
  key          text PRIMARY KEY,
  window_start timestamptz NOT NULL DEFAULT now(),
  count        integer NOT NULL DEFAULT 0
);

-- ── Certificates ────────────────────────────────────────────────────────────
-- A template is a background picture (the designed certificate without a name) plus where the
-- name, date and verify code go. Positions are fractions of the picture (0..1), so any size works.
CREATE TABLE IF NOT EXISTS certificate_templates (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title       text        NOT NULL,
  image_key   text        NOT NULL,
  width       integer     NOT NULL CHECK (width BETWEEN 200 AND 10000),
  height      integer     NOT NULL CHECK (height BETWEEN 200 AND 10000),
  fields      jsonb       NOT NULL DEFAULT '{}',
  archived    boolean     NOT NULL DEFAULT false,
  created_by  bigint      REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- One issued certificate. The name and course text are copied in, so later edits to a user or batch
-- do not change a certificate already given. The code is what the public verify page looks up.
CREATE TABLE IF NOT EXISTS certificates (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  template_id bigint      NOT NULL REFERENCES certificate_templates(id),
  user_id     bigint      NOT NULL REFERENCES users(id),
  batch_id    bigint      REFERENCES batches(id),
  name_text   text        NOT NULL,
  course_text text        NOT NULL DEFAULT '',
  issued_on   date        NOT NULL DEFAULT CURRENT_DATE,
  code        text        NOT NULL UNIQUE,
  revoked     boolean     NOT NULL DEFAULT false,
  issued_by   bigint      REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS certificates_user_idx ON certificates(user_id);
-- A student gets a template once (a revoked one can be given again).
CREATE UNIQUE INDEX IF NOT EXISTS certificates_one_per_template ON certificates(template_id, user_id) WHERE NOT revoked;

-- A student asks for a printed copy to be posted.
CREATE TABLE IF NOT EXISTS certificate_requests (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  certificate_id bigint      NOT NULL REFERENCES certificates(id),
  user_id        bigint      NOT NULL REFERENCES users(id),
  full_name      text        NOT NULL,
  phone          text        NOT NULL,
  address        text        NOT NULL,
  city           text        NOT NULL,
  country        text        NOT NULL DEFAULT 'Pakistan',
  status         text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'printed', 'posted', 'cancelled')),
  note           text        NOT NULL DEFAULT '',
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS certificate_requests_status_idx ON certificate_requests(status);
-- Optional map pin from the student's "Use my current location" (numbers only, so no stored link can point elsewhere).
ALTER TABLE certificate_requests ADD COLUMN IF NOT EXISTS lat numeric(9,6) CHECK (lat BETWEEN -90 AND 90);
ALTER TABLE certificate_requests ADD COLUMN IF NOT EXISTS lng numeric(9,6) CHECK (lng BETWEEN -180 AND 180);
-- One open request per certificate.
CREATE UNIQUE INDEX IF NOT EXISTS certificate_requests_open ON certificate_requests(certificate_id) WHERE status IN ('pending', 'printed');

CREATE OR REPLACE TRIGGER certificate_templates_no_delete BEFORE DELETE ON certificate_templates FOR EACH ROW EXECUTE FUNCTION forbid_delete();
CREATE OR REPLACE TRIGGER certificates_no_delete          BEFORE DELETE ON certificates          FOR EACH ROW EXECUTE FUNCTION forbid_delete();
CREATE OR REPLACE TRIGGER certificate_requests_no_delete  BEFORE DELETE ON certificate_requests  FOR EACH ROW EXECUTE FUNCTION forbid_delete();

-- ── Results ─────────────────────────────────────────────────────────────────
-- Marks are worked out from exam attempts (src/lib/results.ts); this only keeps the batch's
-- pass mark and whether students may see their result card yet.
CREATE TABLE IF NOT EXISTS batch_results (
  batch_id     bigint      PRIMARY KEY REFERENCES batches(id),
  pass_percent integer     NOT NULL DEFAULT 33 CHECK (pass_percent BETWEEN 1 AND 100),
  published    boolean     NOT NULL DEFAULT false,
  published_at timestamptz,
  published_by bigint      REFERENCES users(id),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

-- Each result email sent (or failed), so the office can see who was told.
CREATE TABLE IF NOT EXISTS result_emails (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  batch_id   bigint      NOT NULL REFERENCES batches(id),
  user_id    bigint      NOT NULL REFERENCES users(id),
  ok         boolean     NOT NULL,
  error      text        NOT NULL DEFAULT '',
  sent_by    bigint      REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS result_emails_batch_idx ON result_emails(batch_id, user_id);

CREATE OR REPLACE TRIGGER batch_results_no_delete BEFORE DELETE ON batch_results FOR EACH ROW EXECUTE FUNCTION forbid_delete();
CREATE OR REPLACE TRIGGER result_emails_no_delete BEFORE DELETE ON result_emails FOR EACH ROW EXECUTE FUNCTION forbid_delete();

-- ── Public home page ────────────────────────────────────────────────────────
-- Course card details shown before sign-in (all optional, free text so the office writes "Rs 15,000").
ALTER TABLE batches ADD COLUMN IF NOT EXISTS price    text    NOT NULL DEFAULT '';
ALTER TABLE batches ADD COLUMN IF NOT EXISTS duration text    NOT NULL DEFAULT '';
ALTER TABLE batches ADD COLUMN IF NOT EXISTS sessions integer CHECK (sessions IS NULL OR sessions BETWEEN 1 AND 1000);
ALTER TABLE batches ADD COLUMN IF NOT EXISTS delivery text    NOT NULL DEFAULT 'live';
-- Coming-soon batches ticked here are announced in the home page popup.
ALTER TABLE batches ADD COLUMN IF NOT EXISTS in_popup boolean NOT NULL DEFAULT false;
DO $$ BEGIN
  ALTER TABLE batches ADD CONSTRAINT batches_delivery_chk CHECK (delivery IN ('live', 'recorded'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Teachers of a batch: taking one off switches the row off, it is never deleted.
ALTER TABLE batch_trainers ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;

-- Who teaches each subject. A subject with nobody chosen is open to every teacher of its batch.
-- Taking a teacher off switches the row off, it is never deleted.
CREATE TABLE IF NOT EXISTS subject_trainers (
  subject_id bigint  NOT NULL REFERENCES subjects(id),
  user_id    bigint  NOT NULL REFERENCES users(id),
  active     boolean NOT NULL DEFAULT true,
  PRIMARY KEY (subject_id, user_id)
);
CREATE INDEX IF NOT EXISTS subject_trainers_user_idx ON subject_trainers(user_id);

-- Big pictures in the slider at the top of the home page.
CREATE TABLE IF NOT EXISTS home_banners (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  image_key  text        NOT NULL,
  title      text        NOT NULL DEFAULT '',
  link       text        NOT NULL DEFAULT '',
  sort       integer     NOT NULL DEFAULT 0,
  visible    boolean     NOT NULL DEFAULT true,
  archived   boolean     NOT NULL DEFAULT false,
  created_by bigint      REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE TRIGGER home_banners_no_delete BEFORE DELETE ON home_banners FOR EACH ROW EXECUTE FUNCTION forbid_delete();


-- Password reset links: only the hash of the token is kept; a used or expired link is kept, never deleted.
CREATE TABLE IF NOT EXISTS password_resets (
  token_hash text        PRIMARY KEY,
  user_id    bigint      NOT NULL REFERENCES users(id),
  expires_at timestamptz NOT NULL,
  used_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS password_resets_user ON password_resets (user_id, created_at);
CREATE OR REPLACE TRIGGER password_resets_no_delete BEFORE DELETE ON password_resets FOR EACH ROW EXECUTE FUNCTION forbid_delete();


-- Student card: a random code behind the QR on the profile (for attendance scans). Not guessable, so it cannot be forged.
ALTER TABLE users ADD COLUMN IF NOT EXISTS card_code text UNIQUE;

-- Support tickets: a student opens one, staff and student write back and forth, staff close it.
CREATE TABLE IF NOT EXISTS tickets (
  id          bigint GENERATED ALWAYS AS IDENTITY (START WITH 1001) PRIMARY KEY,
  user_id     bigint      NOT NULL REFERENCES users(id),
  service     text        NOT NULL CHECK (service IN ('billing', 'academic', 'technical')),
  subject     text        NOT NULL CHECK (length(subject) BETWEEN 3 AND 150),
  status      text        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  last_by     bigint      REFERENCES users(id),
  last_at     timestamptz NOT NULL DEFAULT now(),
  closed_by   bigint      REFERENCES users(id),
  closed_at   timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tickets_user ON tickets (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS tickets_status ON tickets (status, last_at DESC);
CREATE TABLE IF NOT EXISTS ticket_messages (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ticket_id  bigint      NOT NULL REFERENCES tickets(id),
  user_id    bigint      NOT NULL REFERENCES users(id),
  body       text        NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ticket_messages_ticket ON ticket_messages (ticket_id, id);
CREATE OR REPLACE TRIGGER tickets_no_delete BEFORE DELETE ON tickets FOR EACH ROW EXECUTE FUNCTION forbid_delete();
CREATE OR REPLACE TRIGGER ticket_messages_no_delete BEFORE DELETE ON ticket_messages FOR EACH ROW EXECUTE FUNCTION forbid_delete();


-- Invoices and the payments made against them. The status (unpaid / partly / paid / over) is worked out
-- from the payments, never typed in. Nothing is deleted: an invoice is cancelled, a wrong payment is voided.
CREATE TABLE IF NOT EXISTS invoices (
  id            bigint GENERATED ALWAYS AS IDENTITY (START WITH 5001) PRIMARY KEY,
  user_id       bigint        NOT NULL REFERENCES users(id),
  batch_id      bigint        REFERENCES batches(id),
  title         text          NOT NULL CHECK (length(title) BETWEEN 2 AND 150),
  amount        numeric(12,2) NOT NULL CHECK (amount > 0 AND amount <= 10000000),
  currency      text          NOT NULL DEFAULT 'PKR' CHECK (currency IN ('PKR', 'USD')),
  invoice_date  date          NOT NULL DEFAULT current_date,
  due_date      date,
  note          text          NOT NULL DEFAULT '',
  cancelled     boolean       NOT NULL DEFAULT false,
  cancel_reason text          NOT NULL DEFAULT '',
  created_by    bigint        REFERENCES users(id),
  created_at    timestamptz   NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS invoices_user ON invoices (user_id, id DESC);
CREATE TABLE IF NOT EXISTS payments (
  id          bigint GENERATED ALWAYS AS IDENTITY (START WITH 7001) PRIMARY KEY,
  invoice_id  bigint        NOT NULL REFERENCES invoices(id),
  amount      numeric(12,2) NOT NULL CHECK (amount > 0 AND amount <= 10000000),
  method      text          NOT NULL CHECK (method IN ('bank', 'cash', 'card', 'other')),
  reference   text          NOT NULL DEFAULT '',
  paid_on     date          NOT NULL DEFAULT current_date,
  voided      boolean       NOT NULL DEFAULT false,
  void_reason text          NOT NULL DEFAULT '',
  recorded_by bigint        REFERENCES users(id),
  created_at  timestamptz   NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payments_invoice ON payments (invoice_id);
CREATE OR REPLACE TRIGGER invoices_no_delete BEFORE DELETE ON invoices FOR EACH ROW EXECUTE FUNCTION forbid_delete();
CREATE OR REPLACE TRIGGER payments_no_delete BEFORE DELETE ON payments FOR EACH ROW EXECUTE FUNCTION forbid_delete();


-- ── Public instructor profiles and counseling (Website settings) ───────────────
-- An instructor is a public profile (photo, title, qualifications), apart from trainer logins.
CREATE TABLE IF NOT EXISTS instructors (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name           text        NOT NULL,
  title          text        NOT NULL DEFAULT '',
  qualifications text        NOT NULL DEFAULT '',
  bio            text        NOT NULL DEFAULT '',
  image_key      text,
  counsellor     boolean     NOT NULL DEFAULT false,
  visible        boolean     NOT NULL DEFAULT true,
  sort           integer     NOT NULL DEFAULT 0,
  archived       boolean     NOT NULL DEFAULT false,
  created_by     bigint      REFERENCES users(id),
  created_at     timestamptz NOT NULL DEFAULT now()
);
-- Which courses an instructor teaches. Taken off = active false (rows are kept).
CREATE TABLE IF NOT EXISTS instructor_courses (
  instructor_id bigint  NOT NULL REFERENCES instructors(id),
  course_id     bigint  NOT NULL REFERENCES courses(id),
  active        boolean NOT NULL DEFAULT true,
  PRIMARY KEY (instructor_id, course_id)
);
CREATE INDEX IF NOT EXISTS instructor_courses_course ON instructor_courses (course_id) WHERE active;

-- Appointment requests from the public counseling page. Personal data: only admins read these.
CREATE TABLE IF NOT EXISTS counseling_requests (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name          text        NOT NULL,
  phone         text        NOT NULL,
  email         text        NOT NULL DEFAULT '',
  kind          text        NOT NULL,
  mode          text        NOT NULL DEFAULT 'online' CHECK (mode IN ('online', 'in_person')),
  instructor_id bigint      REFERENCES instructors(id),
  preferred     text        NOT NULL DEFAULT '',
  message       text        NOT NULL DEFAULT '',
  status        text        NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'done', 'closed')),
  staff_note    text        NOT NULL DEFAULT '',
  handled_by    bigint      REFERENCES users(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS counseling_requests_status ON counseling_requests (status, id DESC);
CREATE OR REPLACE TRIGGER instructors_no_delete         BEFORE DELETE ON instructors         FOR EACH ROW EXECUTE FUNCTION forbid_delete();
CREATE OR REPLACE TRIGGER instructor_courses_no_delete  BEFORE DELETE ON instructor_courses  FOR EACH ROW EXECUTE FUNCTION forbid_delete();
CREATE OR REPLACE TRIGGER counseling_requests_no_delete BEFORE DELETE ON counseling_requests FOR EACH ROW EXECUTE FUNCTION forbid_delete();


-- Headline numbers on the home page (like almidrar.com). Fixed rows, edited in Website settings → Numbers.
CREATE TABLE IF NOT EXISTS home_stats (
  key        text        PRIMARY KEY,
  label      text        NOT NULL,
  value      bigint      NOT NULL DEFAULT 0 CHECK (value >= 0),
  suffix     text        NOT NULL DEFAULT '',
  visible    boolean     NOT NULL DEFAULT true,
  sort       int         NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO home_stats (key, label, value, suffix, sort) VALUES
  ('courses',     'Courses & Workshops',  100, '+',  1),
  ('online',      'Online Students',       30, 'K+', 2),
  ('graduated',   'Graduated Students',   100, 'K+', 3),
  ('counselling', 'Counselling Sessions', 800, '+',  4)
ON CONFLICT (key) DO NOTHING;
CREATE OR REPLACE TRIGGER home_stats_no_delete BEFORE DELETE ON home_stats FOR EACH ROW EXECUTE FUNCTION forbid_delete();

-- Editable home-page content: questions, learner reviews and YouTube videos. Rows are archived, never deleted.
CREATE TABLE IF NOT EXISTS home_content (
  id bigserial PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('faq','review','video')),
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  extra text NOT NULL DEFAULT '',
  rating int NOT NULL DEFAULT 5 CHECK (rating BETWEEN 1 AND 5),
  sort int NOT NULL DEFAULT 0,
  visible boolean NOT NULL DEFAULT true,
  archived boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE TRIGGER home_content_no_delete BEFORE DELETE ON home_content FOR EACH ROW EXECUTE FUNCTION forbid_delete();

-- Reviews written by enrolled students (optionally with a short video). Shown on the home page only after an admin approves.
CREATE TABLE IF NOT EXISTS course_reviews (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     bigint      NOT NULL REFERENCES users(id),
  batch_id    bigint      NOT NULL REFERENCES batches(id),
  rating      int         NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body        text        NOT NULL,
  video_key   text,
  video_mime  text,
  video_size  bigint,
  status      text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'hidden')),
  reviewed_by bigint      REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, batch_id)
);
CREATE INDEX IF NOT EXISTS course_reviews_status_idx ON course_reviews(status, updated_at DESC);
-- The student's own video is kept when the office uploads an edited copy.
ALTER TABLE course_reviews ADD COLUMN IF NOT EXISTS original_video_key text;
ALTER TABLE course_reviews ADD COLUMN IF NOT EXISTS edited_by bigint REFERENCES users(id);
CREATE OR REPLACE TRIGGER course_reviews_no_delete BEFORE DELETE ON course_reviews FOR EACH ROW EXECUTE FUNCTION forbid_delete();

-- More Zoom accounts (the main one stays in the server's env). The client secret is stored encrypted
-- with DATA_KEY and is never sent back to the browser. Switched off, never deleted.
CREATE TABLE IF NOT EXISTS zoom_accounts (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  label       text        NOT NULL CHECK (length(label) BETWEEN 2 AND 80),
  account_id  text        NOT NULL,
  client_id   text        NOT NULL,
  secret_enc  text        NOT NULL,
  active      boolean     NOT NULL DEFAULT true,
  added_by    bigint      REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, client_id)
);
CREATE OR REPLACE TRIGGER zoom_accounts_no_delete BEFORE DELETE ON zoom_accounts FOR EACH ROW EXECUTE FUNCTION forbid_delete();
-- Which Zoom account a class was made on (NULL = the main one), and its cloud recording.
ALTER TABLE live_classes ADD COLUMN IF NOT EXISTS zoom_account_id bigint REFERENCES zoom_accounts(id);
ALTER TABLE live_classes ADD COLUMN IF NOT EXISTS cloud_recording boolean NOT NULL DEFAULT false;
ALTER TABLE live_classes ADD COLUMN IF NOT EXISTS recording_activity_id bigint REFERENCES activities(id);
ALTER TABLE live_classes ADD COLUMN IF NOT EXISTS zoom_deleted boolean NOT NULL DEFAULT false;
-- Chosen per class: add its cloud recording to the section by itself.
ALTER TABLE live_classes ADD COLUMN IF NOT EXISTS auto_add_recording boolean NOT NULL DEFAULT false;

-- Our own signal that the teacher is in the class (Zoom's meeting status can lag): set when staff start
-- from the portal, cleared when they leave from the portal.
ALTER TABLE live_classes ADD COLUMN IF NOT EXISTS host_started_at timestamptz;
ALTER TABLE live_classes ADD COLUMN IF NOT EXISTS host_left_at timestamptz;
-- Last sign of life from a host who is inside the meeting in the portal (every 25 seconds).
ALTER TABLE live_classes ADD COLUMN IF NOT EXISTS host_seen_at timestamptz;
-- The last moment the class was known to be on (host's page or Zoom): off again after its start time = the class is over.
ALTER TABLE live_classes ADD COLUMN IF NOT EXISTS on_air_at timestamptz;
-- Staff asked for Zoom's own start link (Zoom Workplace): then our pages cannot see who is inside, and Zoom's word counts.
ALTER TABLE live_classes ADD COLUMN IF NOT EXISTS app_at timestamptz;

-- One device per student per live class. via 'page' stays held while the page pings (75 s);
-- via 'app' (Zoom app, cannot be watched) is held for 4 hours. Switching device is limited.
CREATE TABLE IF NOT EXISTS live_devices (
  user_id     bigint      NOT NULL REFERENCES users(id),
  activity_id bigint      NOT NULL REFERENCES activities(id),
  device      text        NOT NULL CHECK (length(device) BETWEEN 8 AND 64),
  via         text        NOT NULL CHECK (via IN ('page', 'app')),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  switches    integer     NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, activity_id)
);
CREATE OR REPLACE TRIGGER live_devices_no_delete BEFORE DELETE ON live_devices FOR EACH ROW EXECUTE FUNCTION forbid_delete();

-- Simple settings the office can change (one row per setting).
CREATE TABLE IF NOT EXISTS app_settings (
  key        text PRIMARY KEY,
  value      jsonb       NOT NULL,
  updated_by bigint      REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO app_settings (key, value) VALUES ('recordings', '{"autoAdd": true}') ON CONFLICT (key) DO NOTHING;
-- Recording starts switched on (the owner's rule, 31 Dec 2026). Changes only the old starting value; a choice made later stays.
UPDATE app_settings SET value = '{"autoAdd": true}', updated_at = now() WHERE key = 'recordings' AND value = '{"autoAdd": false}' AND updated_at < '2026-12-31';
-- When Zoom was last asked for this class's recording, so classes without one never hold up the others.
ALTER TABLE live_classes ADD COLUMN IF NOT EXISTS rec_checked_at timestamptz;

-- Attendance by scanning the student card QR in class: one mark per student, batch and day (Pakistan date).
CREATE TABLE IF NOT EXISTS qr_attendance (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    bigint      NOT NULL REFERENCES users(id),
  batch_id   bigint      NOT NULL REFERENCES batches(id),
  day        date        NOT NULL,
  scanned_by bigint      REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, batch_id, day)
);
CREATE INDEX IF NOT EXISTS qr_attendance_batch_idx ON qr_attendance(batch_id, day);
CREATE OR REPLACE TRIGGER qr_attendance_no_delete BEFORE DELETE ON qr_attendance FOR EACH ROW EXECUTE FUNCTION forbid_delete();

-- Official numbers the public can check ("is this WhatsApp really Al Midrar?"). The check answers with the team only,
-- never a person's name. Numbers are kept as +countrycode digits. Switched off, never deleted.
CREATE TABLE IF NOT EXISTS official_numbers (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  phone      text        NOT NULL UNIQUE CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),
  team       text        NOT NULL CHECK (length(team) BETWEEN 2 AND 60),
  whatsapp   boolean     NOT NULL DEFAULT true,
  calls      boolean     NOT NULL DEFAULT true,
  active     boolean     NOT NULL DEFAULT true,
  added_by   bigint      REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- The role behind the number, like "Team lead" (a role, never a name). Empty: only the team is shown.
ALTER TABLE official_numbers ADD COLUMN IF NOT EXISTS designation text NOT NULL DEFAULT '';
DO $$ BEGIN
  ALTER TABLE official_numbers ADD CONSTRAINT official_numbers_designation_len CHECK (length(designation) <= 60);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE OR REPLACE TRIGGER official_numbers_no_delete BEFORE DELETE ON official_numbers FOR EACH ROW EXECUTE FUNCTION forbid_delete();
-- The numbers almidrar.com already shows publicly.
INSERT INTO official_numbers (phone, team) VALUES
  ('+923314153322', 'Al Midrar office'), ('+923354643727', 'Al Midrar office'), ('+17373124744', 'Al Midrar USA office')
ON CONFLICT (phone) DO NOTHING;
-- The welfare foundation's published number, for donations.
INSERT INTO official_numbers (phone, team, designation) VALUES ('+923330665954', 'Midrar Welfare Foundation', 'Donations')
ON CONFLICT (phone) DO NOTHING;

-- Numbers visitors reported as pretending to be Al Midrar. Only the number, an optional note and the time: nothing about who reported.
CREATE TABLE IF NOT EXISTS number_reports (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  phone       text        NOT NULL,
  note        text        NOT NULL DEFAULT '' CHECK (length(note) <= 300),
  status      text        NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'checked')),
  checked_by  bigint      REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS number_reports_status_idx ON number_reports(status, created_at DESC);
CREATE OR REPLACE TRIGGER number_reports_no_delete BEFORE DELETE ON number_reports FOR EACH ROW EXECUTE FUNCTION forbid_delete();
-- Questions as on almidrar.com: its home page six first (shown on our home page), then its FAQ page (on /faqs).
-- Answers that describe the old shop (checkout, gateways, Umrah) start hidden; the office can show them in Website > Questions.
INSERT INTO home_content (kind,title,body,sort,visible) SELECT 'faq',v.t,v.b,v.s,v.vis FROM (VALUES
  ('What types of courses does Al-Midrar Institute offer?','We provide a range of courses, including Islamic studies, personal development, and religious education programs designed for all levels.',1,true),
  ('How can I register for a course?','You can register for any of our courses through our website by following the instructions on the course page. For assistance, contact our support team.',2,true),
  ('Are there separate arrangements for male and female attendees?','Yes, we ensure that all events and classes have appropriate arrangements for both male and female participants to maintain comfort and privacy.',3,true),
  ('Can I access Al-Midrar courses online from anywhere?','Yes, Al-Midrar offers online learning options, allowing students to access courses and recorded classes from anywhere in the world.',4,true),
  ('Does Al-Midrar Institute offer Arabic language courses?','Yes, Al-Midrar offers both a Diploma in Arabic Language and Applicative Quranic Arabic for learners who want to improve their Arabic and understand the Quran more deeply.',5,true),
  ('Does Al-Midrar provide counseling services?','Yes, Al-Midrar provides faith-based counseling, including marriage, career, and business counseling, designed to offer guidance through an Islamic perspective.',6,true),
  ('What is Al Midrar Institute?','Al Midrar Institute is an Islamic learning platform offering faith-based education, counseling, and spiritual development under the guidance of Shaykh Atif Ahmed. From foundational to advanced courses, it aims to help individuals connect knowledge with action through authentic Islamic teachings. Visit the About Page to learn more about the vision and mission.',10,true),
  ('How can I enroll in a course at Al Midrar Institute?','To enroll, simply visit the Home Page or the Courses Section, select your desired course such as Seerah 360 or Diploma Arabic Language, and click “Enroll Now.” You’ll be redirected to checkout where your registration completes automatically.',11,false),
  ('Can I learn online from anywhere in the world?','Yes, all Al Midrar courses are conducted online with recorded access for international students. Whether you join Safwa Alim Program or Durood O Salaam, you can attend sessions globally at your own convenience.',12,true),
  ('What kind of courses does Al Midrar offer?','The institute offers diverse subjects including Diploma in Islamic Finance & Trade, Hadith Qudsi, Art of War, and 99 Names of Allah. Each program integrates Islamic values with practical life understanding.',13,true),
  ('What is the Safwa Alim Program?','The Safwa Alim Program is a flagship advanced Islamic course that develops students into knowledgeable leaders through Quran, Hadith, and Fiqh. It’s designed for individuals seeking in-depth Islamic scholarship and guided mentorship.',14,true),
  ('Is there any course to improve Arabic language skills?','Yes, Al Midrar offers Diploma in Arabic Language and Applicative Quranic Arabic for students who want to understand Quran directly in its original language.',15,true),
  ('How can I get marriage or career counseling?','You can book sessions through the Counseling Page. Shaykh Atif Ahmed personally conducts Marriage Counseling, Career Counseling, and Business Counseling to help you find clarity and peace through Islamic guidance.',16,true),
  ('Are counseling sessions online or in-person?','All Al Midrar Counseling sessions are conducted online via video meeting. It allows you to seek authentic Islamic guidance from anywhere in the world. Visit the Counseling Page to book your session.',17,true),
  ('How can I make a welfare donation?','You can contribute to our welfare projects via Al Midrar Welfare. Choose from initiatives like Donate for Meal, Solar Water Well, or Waqf Qurbani (Cow) — all transparent and Shariah-compliant.',18,true),
  ('Are welfare donations Zakat-eligible?','Yes, many Welfare Programs such as Donate for Rashan and Flood Relief Campaign 2025 are eligible for Zakat. Funds are distributed with transparency and accountability.',19,true),
  ('How can I join an Umrah Package?','Visit the Umrah Packages Page to explore spiritually enriching packages that combine religious learning with guided experiences, helping you perform Umrah with understanding and sincerity.',20,false),
  ('What is the benefit of logging into the website?','Once logged in, you can access your purchased courses, view progress, and download certificates. To login, buy any course such as Online Public Speaking — after checkout, your account will be auto-created.',21,false),
  ('How can I log in if I get logged out?','If you’ve logged out accidentally, check your email (the one used at checkout). You’ll find a link to set a new password. Then visit Al Midrar Login Page and use your email + new password to reaccess your account. No need to repurchase.',22,false),
  ('Can I create an account without purchasing a course?','No, Al Midrar Institute automatically creates your account when you buy a course. Direct sign-up isn’t available to ensure verified enrollments only.',23,false),
  ('Are there any free courses available?','Occasionally, short lectures or introductory courses like Anti Depressant or 99 Names of Allah are offered free. Stay updated via the Home Page announcements.',24,true),
  ('What if I forget my password?','Click “Forgot Password” on the login page, and a reset link will be emailed to you. This is available for all users who purchased courses like Seerah 360 or others.',25,true),
  ('Are my payments secure?','Yes, payments on Al Midrar are 100% secure and encrypted. You can pay through multiple gateways safely. Read our Terms & Conditions for payment policies.',26,false),
  ('How can I verify my certificate or contact number?','To verify official numbers or certificates, visit our Verification Section on the Contact Page. This ensures communication only through verified Al Midrar channels.',27,true),
  ('What is the benefit of the Durood O Salaam course?','The Durood O Salaam Course helps students understand the spiritual and historical significance of sending blessings upon the Prophet ﷺ, enhancing love and connection with the Sunnah.',28,true),
  ('Is there a public speaking course available?','Yes, Online Public Speaking helps students communicate confidently with Islamic ethics — ideal for youth and professionals.',29,true),
  ('Can females join Al Midrar courses?','Absolutely. Sisters from all over the world join programs like Happy Marriage and Arabic Diploma in a modest, segregated environment.',30,true),
  ('Are classes recorded?','Yes, every class whether from Seerah 360 or Applicative Quranic Arabic — is recorded for later access through your student dashboard.',31,true),
  ('How can I track my progress?','Login to your student dashboard to see completion progress, quiz scores, and course certificates. This applies to all enrolled programs including Diplomas and Short Courses.',32,true),
  ('How are teachers selected?','All instructors are trained under Shaykh Atif Ahmed’s supervision ensuring Islamic authenticity, clarity, and modern relevance in every course.',33,true),
  ('How can I share my feedback or testimonial?','Students can post genuine reviews on the Review Page helping others understand the impact of Al Midrar’s courses and programs.',34,true),
  ('How long are the courses?','Duration varies from short-term programs like Art of War to long-term ones like the Safwa Alim Program. Details are mentioned on each course page.',35,true),
  ('Are there any live Q&A sessions?','Yes, live sessions are conducted periodically for students of active courses to interact directly with instructors.',36,true),
  ('Can I request a course topic?','Students may suggest topics through the Contact Page. Suggestions are reviewed to design future programs that address modern challenges.',37,true),
  ('How does Al Midrar ensure course authenticity?','Every course is designed under the direct supervision of Shaykh Atif Ahmed to maintain authenticity and alignment with Quran and Sunnah. Programs like Hadith Qudsi and Tarjuma tul Quran reflect scholarly depth and verified content.',38,true),
  ('Is there any counseling related to business ethics?','Yes, the Business Counseling sessions guide entrepreneurs to make ethical and value-based business decisions rooted in Islamic principles.',39,true),
  ('Does Al Midrar offer guidance for students confused about their career?','Definitely. Career Counseling helps students and professionals identify strengths, passions, and directions that align with Deen and Dunya balance.',40,true),
  ('Are Al Midrar’s counseling sessions private?','Yes, all Faith-Based Counseling sessions are confidential. Your discussions remain secure and private, handled with professionalism and care.',41,true),
  ('What is the purpose of the Welfare section?','The Welfare Section supports projects like Solar Water Wells and Rashan Distribution — all aimed at empowering families through Islamic charity and social responsibility.',42,true),
  ('Can I donate on behalf of someone else?','Yes, you may dedicate any Welfare Donation on behalf of a loved one for Sadaqah Jariyah. Popular options include Waqf Qurbani (Goat) and Meal Donation.',43,true),
  ('Can I track how my donation is used?','Yes, donors receive updates through Welfare Project Reports. You can also contact our Support Team for impact photos and campaign transparency.',44,true),
  ('Are there any refund policies?','Refunds are generally not applicable after enrollment or donation confirmation. Please review our Terms and Conditions for detailed policies regarding refunds or cancellations.',45,true),
  ('How can I get spiritual motivation apart from courses?','Follow the institute’s lectures and updates via the Home Page and enroll in programs like Art of War or Anti Depressant for deep spiritual insight.',46,true),
  ('How can I connect with Shaykh Atif Ahmed directly?','You may connect with Shaykh Atif Ahmed through official Counseling Sessions or verified channels listed on the Contact Page. Direct communication outside official links is not permitted.',47,true),
  ('Can I join multiple courses at once?','Yes, you can enroll in multiple programs simultaneously, such as Hadith Qudsi and Durood O Salaam. Each course appears separately in your student dashboard.',48,true),
  ('What devices can I use to access classes?','You can access all sessions on mobile, tablet, or laptop through your Al Midrar account. Recorded classes ensure flexible learning anywhere, anytime.',49,true),
  ('How long do I have access to course recordings?','Once enrolled, you’ll retain lifetime access to recordings unless otherwise mentioned on the course page, such as in Seerah 360.',50,true),
  ('Is there any verification method for WhatsApp numbers?','Yes, if you wish to verify whether a WhatsApp number claiming to represent Al Midrar is official, please visit the Verify Section on our Contact Page for confirmation.',51,true),
  ('How can I contact the support team?','You can reach us through the Contact Page, email info@almidrar.com, or WhatsApp via official verified numbers available on the same page.',52,true),
  ('Can I visit Al Midrar Institute physically?','Al Midrar operates primarily online to reach global learners. However, occasional on-ground events are announced through the Home Page and social channels.',53,true),
  ('How can I stay updated about new courses?','Keep checking the Courses Section and subscribe to our updates. You can also follow the Review Page for student experiences with new programs.',54,true),
  ('How can I share my experience after completing a course?','Once your course is complete, you can share your experience publicly by submitting feedback on the Review Page. This helps other learners make informed decisions.',55,true),
  ('What happens if I face technical issues during a live session?','If you face any connectivity or login issues during live classes, contact our Technical Support. You can also rewatch the recorded session later in your dashboard.',56,true),
  ('Why should I choose Al Midrar Institute over others?','Al Midrar Institute combines classical Islamic knowledge with modern relevance, guided by Shaykh Atif Ahmed. Its authentic courses, transparent welfare work, personalized Counseling, and integrity-driven Umrah Packages make it a trusted choice for learners seeking both Deen and personal growth.',57,true)
) AS v(t,b,s,vis)
  WHERE NOT EXISTS (SELECT 1 FROM home_content WHERE kind='faq');
UPDATE home_content SET title='What types of courses does Al-Midrar Institute offer?', body='We provide a range of courses, including Islamic studies, personal development, and religious education programs designed for all levels.', updated_at=now() WHERE kind='faq' AND title='What courses does Al Midrar offer?' AND NOT archived;
UPDATE home_content SET title='How can I register for a course?', body='You can register for any of our courses through our website by following the instructions on the course page. For assistance, contact our support team.', updated_at=now() WHERE kind='faq' AND title='How do I register for a course?' AND NOT archived;
UPDATE home_content SET title='Are there separate arrangements for male and female attendees?', body='Yes, we ensure that all events and classes have appropriate arrangements for both male and female participants to maintain comfort and privacy.', updated_at=now() WHERE kind='faq' AND title='Are there separate arrangements for men and women?' AND NOT archived;
UPDATE home_content SET title='Can I access Al-Midrar courses online from anywhere?', body='Yes, Al-Midrar offers online learning options, allowing students to access courses and recorded classes from anywhere in the world.', updated_at=now() WHERE kind='faq' AND title='Can I study online from anywhere?' AND NOT archived;
UPDATE home_content SET title='Does Al-Midrar Institute offer Arabic language courses?', body='Yes, Al-Midrar offers both a Diploma in Arabic Language and Applicative Quranic Arabic for learners who want to improve their Arabic and understand the Quran more deeply.', updated_at=now() WHERE kind='faq' AND title='Do you teach Arabic?' AND NOT archived;
UPDATE home_content SET title='Does Al-Midrar provide counseling services?', body='Yes, Al-Midrar provides faith-based counseling, including marriage, career, and business counseling, designed to offer guidance through an Islamic perspective.', updated_at=now() WHERE kind='faq' AND title='Does Al Midrar offer counseling?' AND NOT archived;
INSERT INTO home_content (kind,title,body,sort,visible) SELECT 'faq',v.t,v.b,v.s,v.vis FROM (VALUES
  ('What is Al Midrar Institute?','Al Midrar Institute is an Islamic learning platform offering faith-based education, counseling, and spiritual development under the guidance of Shaykh Atif Ahmed. From foundational to advanced courses, it aims to help individuals connect knowledge with action through authentic Islamic teachings. Visit the About Page to learn more about the vision and mission.',10,true),
  ('How can I enroll in a course at Al Midrar Institute?','To enroll, simply visit the Home Page or the Courses Section, select your desired course such as Seerah 360 or Diploma Arabic Language, and click “Enroll Now.” You’ll be redirected to checkout where your registration completes automatically.',11,false),
  ('Can I learn online from anywhere in the world?','Yes, all Al Midrar courses are conducted online with recorded access for international students. Whether you join Safwa Alim Program or Durood O Salaam, you can attend sessions globally at your own convenience.',12,true),
  ('What kind of courses does Al Midrar offer?','The institute offers diverse subjects including Diploma in Islamic Finance & Trade, Hadith Qudsi, Art of War, and 99 Names of Allah. Each program integrates Islamic values with practical life understanding.',13,true),
  ('What is the Safwa Alim Program?','The Safwa Alim Program is a flagship advanced Islamic course that develops students into knowledgeable leaders through Quran, Hadith, and Fiqh. It’s designed for individuals seeking in-depth Islamic scholarship and guided mentorship.',14,true),
  ('Is there any course to improve Arabic language skills?','Yes, Al Midrar offers Diploma in Arabic Language and Applicative Quranic Arabic for students who want to understand Quran directly in its original language.',15,true),
  ('How can I get marriage or career counseling?','You can book sessions through the Counseling Page. Shaykh Atif Ahmed personally conducts Marriage Counseling, Career Counseling, and Business Counseling to help you find clarity and peace through Islamic guidance.',16,true),
  ('Are counseling sessions online or in-person?','All Al Midrar Counseling sessions are conducted online via video meeting. It allows you to seek authentic Islamic guidance from anywhere in the world. Visit the Counseling Page to book your session.',17,true),
  ('How can I make a welfare donation?','You can contribute to our welfare projects via Al Midrar Welfare. Choose from initiatives like Donate for Meal, Solar Water Well, or Waqf Qurbani (Cow) — all transparent and Shariah-compliant.',18,true),
  ('Are welfare donations Zakat-eligible?','Yes, many Welfare Programs such as Donate for Rashan and Flood Relief Campaign 2025 are eligible for Zakat. Funds are distributed with transparency and accountability.',19,true),
  ('How can I join an Umrah Package?','Visit the Umrah Packages Page to explore spiritually enriching packages that combine religious learning with guided experiences, helping you perform Umrah with understanding and sincerity.',20,false),
  ('What is the benefit of logging into the website?','Once logged in, you can access your purchased courses, view progress, and download certificates. To login, buy any course such as Online Public Speaking — after checkout, your account will be auto-created.',21,false),
  ('How can I log in if I get logged out?','If you’ve logged out accidentally, check your email (the one used at checkout). You’ll find a link to set a new password. Then visit Al Midrar Login Page and use your email + new password to reaccess your account. No need to repurchase.',22,false),
  ('Can I create an account without purchasing a course?','No, Al Midrar Institute automatically creates your account when you buy a course. Direct sign-up isn’t available to ensure verified enrollments only.',23,false),
  ('Are there any free courses available?','Occasionally, short lectures or introductory courses like Anti Depressant or 99 Names of Allah are offered free. Stay updated via the Home Page announcements.',24,true),
  ('What if I forget my password?','Click “Forgot Password” on the login page, and a reset link will be emailed to you. This is available for all users who purchased courses like Seerah 360 or others.',25,true),
  ('Are my payments secure?','Yes, payments on Al Midrar are 100% secure and encrypted. You can pay through multiple gateways safely. Read our Terms & Conditions for payment policies.',26,false),
  ('How can I verify my certificate or contact number?','To verify official numbers or certificates, visit our Verification Section on the Contact Page. This ensures communication only through verified Al Midrar channels.',27,true),
  ('What is the benefit of the Durood O Salaam course?','The Durood O Salaam Course helps students understand the spiritual and historical significance of sending blessings upon the Prophet ﷺ, enhancing love and connection with the Sunnah.',28,true),
  ('Is there a public speaking course available?','Yes, Online Public Speaking helps students communicate confidently with Islamic ethics — ideal for youth and professionals.',29,true),
  ('Can females join Al Midrar courses?','Absolutely. Sisters from all over the world join programs like Happy Marriage and Arabic Diploma in a modest, segregated environment.',30,true),
  ('Are classes recorded?','Yes, every class whether from Seerah 360 or Applicative Quranic Arabic — is recorded for later access through your student dashboard.',31,true),
  ('How can I track my progress?','Login to your student dashboard to see completion progress, quiz scores, and course certificates. This applies to all enrolled programs including Diplomas and Short Courses.',32,true),
  ('How are teachers selected?','All instructors are trained under Shaykh Atif Ahmed’s supervision ensuring Islamic authenticity, clarity, and modern relevance in every course.',33,true),
  ('How can I share my feedback or testimonial?','Students can post genuine reviews on the Review Page helping others understand the impact of Al Midrar’s courses and programs.',34,true),
  ('How long are the courses?','Duration varies from short-term programs like Art of War to long-term ones like the Safwa Alim Program. Details are mentioned on each course page.',35,true),
  ('Are there any live Q&A sessions?','Yes, live sessions are conducted periodically for students of active courses to interact directly with instructors.',36,true),
  ('Can I request a course topic?','Students may suggest topics through the Contact Page. Suggestions are reviewed to design future programs that address modern challenges.',37,true),
  ('How does Al Midrar ensure course authenticity?','Every course is designed under the direct supervision of Shaykh Atif Ahmed to maintain authenticity and alignment with Quran and Sunnah. Programs like Hadith Qudsi and Tarjuma tul Quran reflect scholarly depth and verified content.',38,true),
  ('Is there any counseling related to business ethics?','Yes, the Business Counseling sessions guide entrepreneurs to make ethical and value-based business decisions rooted in Islamic principles.',39,true),
  ('Does Al Midrar offer guidance for students confused about their career?','Definitely. Career Counseling helps students and professionals identify strengths, passions, and directions that align with Deen and Dunya balance.',40,true),
  ('Are Al Midrar’s counseling sessions private?','Yes, all Faith-Based Counseling sessions are confidential. Your discussions remain secure and private, handled with professionalism and care.',41,true),
  ('What is the purpose of the Welfare section?','The Welfare Section supports projects like Solar Water Wells and Rashan Distribution — all aimed at empowering families through Islamic charity and social responsibility.',42,true),
  ('Can I donate on behalf of someone else?','Yes, you may dedicate any Welfare Donation on behalf of a loved one for Sadaqah Jariyah. Popular options include Waqf Qurbani (Goat) and Meal Donation.',43,true),
  ('Can I track how my donation is used?','Yes, donors receive updates through Welfare Project Reports. You can also contact our Support Team for impact photos and campaign transparency.',44,true),
  ('Are there any refund policies?','Refunds are generally not applicable after enrollment or donation confirmation. Please review our Terms and Conditions for detailed policies regarding refunds or cancellations.',45,true),
  ('How can I get spiritual motivation apart from courses?','Follow the institute’s lectures and updates via the Home Page and enroll in programs like Art of War or Anti Depressant for deep spiritual insight.',46,true),
  ('How can I connect with Shaykh Atif Ahmed directly?','You may connect with Shaykh Atif Ahmed through official Counseling Sessions or verified channels listed on the Contact Page. Direct communication outside official links is not permitted.',47,true),
  ('Can I join multiple courses at once?','Yes, you can enroll in multiple programs simultaneously, such as Hadith Qudsi and Durood O Salaam. Each course appears separately in your student dashboard.',48,true),
  ('What devices can I use to access classes?','You can access all sessions on mobile, tablet, or laptop through your Al Midrar account. Recorded classes ensure flexible learning anywhere, anytime.',49,true),
  ('How long do I have access to course recordings?','Once enrolled, you’ll retain lifetime access to recordings unless otherwise mentioned on the course page, such as in Seerah 360.',50,true),
  ('Is there any verification method for WhatsApp numbers?','Yes, if you wish to verify whether a WhatsApp number claiming to represent Al Midrar is official, please visit the Verify Section on our Contact Page for confirmation.',51,true),
  ('How can I contact the support team?','You can reach us through the Contact Page, email info@almidrar.com, or WhatsApp via official verified numbers available on the same page.',52,true),
  ('Can I visit Al Midrar Institute physically?','Al Midrar operates primarily online to reach global learners. However, occasional on-ground events are announced through the Home Page and social channels.',53,true),
  ('How can I stay updated about new courses?','Keep checking the Courses Section and subscribe to our updates. You can also follow the Review Page for student experiences with new programs.',54,true),
  ('How can I share my experience after completing a course?','Once your course is complete, you can share your experience publicly by submitting feedback on the Review Page. This helps other learners make informed decisions.',55,true),
  ('What happens if I face technical issues during a live session?','If you face any connectivity or login issues during live classes, contact our Technical Support. You can also rewatch the recorded session later in your dashboard.',56,true),
  ('Why should I choose Al Midrar Institute over others?','Al Midrar Institute combines classical Islamic knowledge with modern relevance, guided by Shaykh Atif Ahmed. Its authentic courses, transparent welfare work, personalized Counseling, and integrity-driven Umrah Packages make it a trusted choice for learners seeking both Deen and personal growth.',57,true)
) AS v(t,b,s,vis)
  WHERE NOT EXISTS (SELECT 1 FROM home_content WHERE kind='faq' AND title='What is Al Midrar Institute?');
INSERT INTO home_content (kind,title,extra,sort) SELECT 'video',v.t,v.e,v.s FROM (VALUES ('Duniya Me Allah Se Mulaqat Ka Shauk Hai?','KmctxwhCyuQ',1),('Zindagi Tumhara Faisla Hai Beta','Fjt4HCoGPLw',2),('Understanding Your Enemies | Podcast 19','TZftOEDoGMM',3),('The Secret to Self-Control & Inner Battle | Podcast 17','Qv-5yyy6o98',4),('Madarsay ka bacha aur kamyabi ka mayar','Of3sW25nIJk',5),('Logon Ki Selection','xUktTri9IV4',6),('Ghulami and Price of Independence | Podcast 20','jiMGcy6raYo',7),('When Life Hits You | Podcast 21','fwNDsTLs1Tg',8)) AS v(t,e,s)
  WHERE NOT EXISTS (SELECT 1 FROM home_content WHERE kind='video');

-- Notices from the office to the students of a batch (a cancelled or changed class, an apology).
-- Shown on the student's dashboard and course page until `until`; hidden by archiving, never deleted.
CREATE TABLE IF NOT EXISTS notices (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  batch_id   bigint      NOT NULL REFERENCES batches(id),
  body       text        NOT NULL CHECK (length(body) BETWEEN 2 AND 2000),
  until      timestamptz NOT NULL,
  archived   boolean     NOT NULL DEFAULT false,
  created_by bigint      REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notices_batch_idx ON notices(batch_id, until);
CREATE OR REPLACE TRIGGER notices_no_delete BEFORE DELETE ON notices FOR EACH ROW EXECUTE FUNCTION forbid_delete();
-- Notices as short, organised reminders: what happened (kind), to which subject, and when the class is.
ALTER TABLE notices ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'note';
ALTER TABLE notices ADD COLUMN IF NOT EXISTS subject text NOT NULL DEFAULT '';
ALTER TABLE notices ADD COLUMN IF NOT EXISTS at timestamptz;
DO $$ BEGIN
  -- Swapped once for the wider list ('postponed' came later); after that nothing is touched.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notices_kind_chk' AND conrelid = 'notices'::regclass AND pg_get_constraintdef(oid) LIKE '%postponed%') THEN
    ALTER TABLE notices DROP CONSTRAINT IF EXISTS notices_kind_chk;
    ALTER TABLE notices ADD CONSTRAINT notices_kind_chk CHECK (kind IN ('new', 'moved', 'postponed', 'cancelled', 'not_live', 'note'));
  END IF;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Super admin: the one admin who manages Zoom accounts, behind a second password of its own.
-- The first admin becomes super admin once (the marker stops this from ever running again).
ALTER TABLE users ADD COLUMN IF NOT EXISTS super_admin boolean NOT NULL DEFAULT false;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM app_settings WHERE key = 'super_admin_seeded')
     AND EXISTS (SELECT 1 FROM users WHERE role = 'admin') THEN
    UPDATE users SET super_admin = true WHERE id = (SELECT min(id) FROM users WHERE role = 'admin' AND active);
    INSERT INTO app_settings (key, value) VALUES ('super_admin_seeded', '{}'::jsonb);
  END IF;
END $$;

-- ── Devices and the security log (2026-12-21) ───────────────────────────────
-- Each sign-in session remembers its device so an admin can see it and sign it out.
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS id bigint GENERATED ALWAYS AS IDENTITY;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS device_id text NOT NULL DEFAULT '';
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS info jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS last_seen timestamptz;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS last_ip text NOT NULL DEFAULT '';
CREATE UNIQUE INDEX IF NOT EXISTS sessions_id_idx ON sessions(id);
ALTER TABLE live_attendance ADD COLUMN IF NOT EXISTS device_id text NOT NULL DEFAULT '';
ALTER TABLE live_attendance ADD COLUMN IF NOT EXISTS device text NOT NULL DEFAULT '';

-- Every sign-in, failed try, sign-out and forced sign-out. Rows can never be changed or deleted, and each
-- row carries a hash of itself and the row before it, so editing any row afterwards breaks the chain.
CREATE TABLE IF NOT EXISTS security_log (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at         timestamptz NOT NULL DEFAULT now(),
  kind       text        NOT NULL,
  user_id    bigint      REFERENCES users(id),
  email      text        NOT NULL DEFAULT '',
  by_user    bigint      REFERENCES users(id),
  ip         text        NOT NULL DEFAULT '',
  device_id  text        NOT NULL DEFAULT '',
  info       jsonb       NOT NULL DEFAULT '{}'::jsonb,
  prev_hash  text        NOT NULL DEFAULT '',
  hash       text        NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS security_log_at_idx ON security_log(at);
CREATE INDEX IF NOT EXISTS security_log_user_idx ON security_log(user_id, at);
CREATE INDEX IF NOT EXISTS security_log_ip_idx ON security_log(ip);

-- The chain links each row to the row written just before it. Ids are handed out before the lock, so two
-- requests at the same moment can get ids in the other order: the last hash is therefore kept here, in
-- write order. old_max = the last id written before this table existed (those rows may branch; see chainCheck).
CREATE TABLE IF NOT EXISTS security_log_tail (
  one boolean PRIMARY KEY DEFAULT true CHECK (one),
  hash text NOT NULL,
  old_max bigint NOT NULL DEFAULT 0
);
CREATE OR REPLACE FUNCTION security_log_chain() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE t security_log_tail%ROWTYPE;
BEGIN
  PERFORM pg_advisory_xact_lock(7314021);
  SELECT * INTO t FROM security_log_tail;
  IF FOUND THEN
    NEW.prev_hash := t.hash;
  ELSE
    SELECT hash INTO NEW.prev_hash FROM security_log ORDER BY id DESC LIMIT 1;
  END IF;
  NEW.prev_hash := COALESCE(NEW.prev_hash, '');
  NEW.hash := encode(sha256(convert_to(NEW.prev_hash || '|' || (to_jsonb(NEW) - 'hash' - 'prev_hash')::text, 'UTF8')), 'hex');
  INSERT INTO security_log_tail (one, hash, old_max)
    VALUES (true, NEW.hash, COALESCE((SELECT max(id) FROM security_log), 0))
    ON CONFLICT (one) DO UPDATE SET hash = EXCLUDED.hash;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE FUNCTION forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% rows can never be changed or deleted.', TG_TABLE_NAME;
END;
$$;
CREATE OR REPLACE TRIGGER security_log_chain BEFORE INSERT ON security_log FOR EACH ROW EXECUTE FUNCTION security_log_chain();
CREATE OR REPLACE TRIGGER security_log_no_change BEFORE UPDATE OR DELETE ON security_log FOR EACH ROW EXECUTE FUNCTION forbid_change();

-- Minutes before the class time that the Zoom meeting starts and students may join: 15, or 30 for the
-- first class of a new batch. The class keeps its own time (start_at) everywhere else.
ALTER TABLE live_classes ADD COLUMN IF NOT EXISTS lead_min integer NOT NULL DEFAULT 15;

-- A student cannot change or reset their own password: they ask, an admin approves, then the reset link is
-- emailed. One open request per student.
CREATE TABLE IF NOT EXISTS password_requests (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     bigint      NOT NULL REFERENCES users(id),
  source      text        NOT NULL DEFAULT 'profile',
  status      text        NOT NULL DEFAULT 'pending',
  created_at  timestamptz NOT NULL DEFAULT now(),
  decided_by  bigint      REFERENCES users(id),
  decided_at  timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS password_requests_open ON password_requests (user_id) WHERE status = 'pending';
CREATE OR REPLACE TRIGGER password_requests_no_delete BEFORE DELETE ON password_requests FOR EACH ROW EXECUTE FUNCTION forbid_delete();

-- ── Asking for more time on an expired batch ────────────────────────────────
-- A student whose access ended asks; an admin gives a new end date or says no. One open ask per batch.
CREATE TABLE IF NOT EXISTS access_requests (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     bigint      NOT NULL REFERENCES users(id),
  batch_id    bigint      NOT NULL REFERENCES batches(id),
  note        text        NOT NULL DEFAULT '' CHECK (length(note) <= 500),
  status      text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined')),
  until       date,
  decided_by  bigint      REFERENCES users(id),
  decided_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS access_requests_open ON access_requests (user_id, batch_id) WHERE status = 'pending';
CREATE OR REPLACE TRIGGER access_requests_no_delete BEFORE DELETE ON access_requests FOR EACH ROW EXECUTE FUNCTION forbid_delete();

-- Watch in order: in such a batch a recording opens only after the earlier ones in its subject are 90% watched.
ALTER TABLE batches ADD COLUMN IF NOT EXISTS in_order boolean NOT NULL DEFAULT false;
-- The real length of a video, the longest any player has reported, so a faked short length cannot finish it early.
-- Demo item: anyone may open it on the public course page, without signing in. Off unless an admin turns it on.
ALTER TABLE activities ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false;
ALTER TABLE activities ADD COLUMN IF NOT EXISTS duration_sec integer CHECK (duration_sec IS NULL OR duration_sec BETWEEN 0 AND 86400);

-- ── Letters of Recommendation (moved in from the LoR portal) ─────────────────
-- A student asks for a letter for one of their courses; staff check the record, hold a viva on Zoom
-- (made like a class meeting) and approve or reject. One open or approved request per course. Never deleted.
CREATE TABLE IF NOT EXISTS lor_requests (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ref             text        NOT NULL UNIQUE,
  user_id         bigint      NOT NULL REFERENCES users(id),
  batch_id        bigint      NOT NULL REFERENCES batches(id),
  full_name       text        NOT NULL CHECK (length(full_name) BETWEEN 2 AND 100),
  age             integer     NOT NULL CHECK (age BETWEEN 10 AND 120),
  address         text        NOT NULL CHECK (length(address) BETWEEN 3 AND 300),
  map_link        text        NOT NULL DEFAULT '' CHECK (length(map_link) <= 300),
  phone           text        NOT NULL DEFAULT '' CHECK (length(phone) <= 30),
  purpose         text        NOT NULL CHECK (length(purpose) BETWEEN 10 AND 1500),
  copy            text        NOT NULL DEFAULT 'soft' CHECK (copy IN ('soft', 'hard')),
  status          text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'viva', 'approved', 'rejected', 'withdrawn')),
  student_note    text        NOT NULL DEFAULT '' CHECK (length(student_note) <= 1000),
  viva_at         timestamptz,
  viva_min        integer     CHECK (viva_min IS NULL OR viva_min BETWEEN 5 AND 120),
  zoom_meeting_id text,
  zoom_account_id bigint      REFERENCES zoom_accounts(id),
  handled_by      bigint      REFERENCES users(id),
  decided_at      timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS lor_requests_one ON lor_requests (user_id, batch_id) WHERE status IN ('pending', 'viva', 'approved');
CREATE INDEX IF NOT EXISTS lor_requests_status ON lor_requests (status, created_at);
CREATE OR REPLACE TRIGGER lor_requests_no_delete BEFORE DELETE ON lor_requests FOR EACH ROW EXECUTE FUNCTION forbid_delete();

-- Every status change, who made it and the note given (the request's timeline).
CREATE TABLE IF NOT EXISTS lor_history (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id  bigint      NOT NULL REFERENCES lor_requests(id),
  from_status text        NOT NULL DEFAULT '',
  to_status   text        NOT NULL,
  actor_id    bigint      REFERENCES users(id),
  viva_at     timestamptz,
  note        text        NOT NULL DEFAULT '' CHECK (length(note) <= 1000),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lor_history_req ON lor_history (request_id, created_at);
-- A student who missed the viva asks for a new time (once per viva; cleared when a new viva is set).
ALTER TABLE lor_requests ADD COLUMN IF NOT EXISTS viva_missed_at timestamptz;
ALTER TABLE lor_requests ADD COLUMN IF NOT EXISTS viva_missed_note text NOT NULL DEFAULT '' CHECK (length(viva_missed_note) <= 500);
CREATE OR REPLACE TRIGGER lor_history_no_delete BEFORE DELETE ON lor_history FOR EACH ROW EXECUTE FUNCTION forbid_delete();

-- A rejected student may object once, within 14 days; an admin accepts (back to pending) or declines.
CREATE TABLE IF NOT EXISTS lor_disputes (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id  bigint      NOT NULL UNIQUE REFERENCES lor_requests(id),
  reason      text        NOT NULL CHECK (length(reason) BETWEEN 20 AND 1500),
  status      text        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'accepted', 'declined')),
  reply       text        NOT NULL DEFAULT '' CHECK (length(reply) <= 1000),
  resolved_by bigint      REFERENCES users(id),
  resolved_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE TRIGGER lor_disputes_no_delete BEFORE DELETE ON lor_disputes FOR EACH ROW EXECUTE FUNCTION forbid_delete();

-- The letter itself. Each saved design is a new row, the newest of a kind is in use, older ones stay.
CREATE TABLE IF NOT EXISTS lor_designs (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind       text        NOT NULL CHECK (kind IN ('exam', 'faculty')),
  image_key  text        NOT NULL,
  width      integer     NOT NULL CHECK (width BETWEEN 200 AND 10000),
  height     integer     NOT NULL CHECK (height BETWEEN 200 AND 10000),
  font       text        NOT NULL DEFAULT 'sans' CHECK (font IN ('sans', 'serif')),
  color      text        NOT NULL DEFAULT '#2c221e' CHECK (color ~ '^#[0-9a-f]{6}$'),
  fields     jsonb       NOT NULL,
  created_by bigint      REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lor_designs_kind ON lor_designs (kind, id DESC);
CREATE OR REPLACE TRIGGER lor_designs_no_delete BEFORE DELETE ON lor_designs FOR EACH ROW EXECUTE FUNCTION forbid_delete();

-- Who signs. One CEO (exam letters), any number of teachers (faculty letters). Hidden, never deleted.
CREATE TABLE IF NOT EXISTS lor_signers (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name          text        NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  title         text        NOT NULL DEFAULT '' CHECK (length(title) <= 120),
  ceo           boolean     NOT NULL DEFAULT false,
  signature_key text,
  active        boolean     NOT NULL DEFAULT true,
  updated_by    bigint      REFERENCES users(id),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS lor_signers_one_ceo ON lor_signers (ceo) WHERE ceo;
INSERT INTO lor_signers (name, title, ceo) SELECT 'Shaykh Adeel', 'CEO, Al Midrar', true WHERE NOT EXISTS (SELECT 1 FROM lor_signers WHERE ceo);
CREATE OR REPLACE TRIGGER lor_signers_no_delete BEFORE DELETE ON lor_signers FOR EACH ROW EXECUTE FUNCTION forbid_delete();

-- Which letter a course gets. No row = the default in lib/letters.ts.
CREATE TABLE IF NOT EXISTS lor_course_letters (
  course_id  bigint      PRIMARY KEY REFERENCES courses(id),
  kind       text        NOT NULL CHECK (kind IN ('exam', 'faculty')),
  signer_id  bigint      REFERENCES lor_signers(id),
  updated_by bigint      REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE TRIGGER lor_course_letters_no_delete BEFORE DELETE ON lor_course_letters FOR EACH ROW EXECUTE FUNCTION forbid_delete();

-- The finished letter of one request: what is printed on it, its PDF, and how often the student may download it.
CREATE TABLE IF NOT EXISTS lor_letters (
  request_id        bigint      PRIMARY KEY REFERENCES lor_requests(id),
  kind              text        NOT NULL CHECK (kind IN ('exam', 'faculty')),
  name_on           text        NOT NULL CHECK (length(name_on) BETWEEN 2 AND 120),
  course_on         text        NOT NULL DEFAULT '' CHECK (length(course_on) <= 200),
  issue_date        text        NOT NULL DEFAULT '' CHECK (length(issue_date) <= 60),
  attendance        text        NOT NULL DEFAULT '' CHECK (length(attendance) <= 40),
  marks             text        NOT NULL DEFAULT '' CHECK (length(marks) <= 40),
  grade             text        NOT NULL DEFAULT '' CHECK (length(grade) <= 40),
  signer_id         bigint      NOT NULL REFERENCES lor_signers(id),
  file_key          text        NOT NULL UNIQUE,
  downloads_allowed integer     NOT NULL DEFAULT 1 CHECK (downloads_allowed BETWEEN 0 AND 100),
  downloads_used    integer     NOT NULL DEFAULT 0 CHECK (downloads_used BETWEEN 0 AND downloads_allowed),
  last_download_at  timestamptz,
  made_by           bigint      REFERENCES users(id),
  made_at           timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE TRIGGER lor_letters_no_delete BEFORE DELETE ON lor_letters FOR EACH ROW EXECUTE FUNCTION forbid_delete();

-- ── Stuck pooler connections ────────────────────────────────────────────────
-- A query with parameters goes in two steps (describe, then run). If a serverless function is frozen between
-- them, the transaction pooler keeps that server connection forever; once all of them are stuck every page
-- and save waits 60 s and fails (seen 2026-12-22). Where pg_cron exists (Supabase), a job ends any pooler
-- connection that has waited on its client in the middle of a query for over 45 s. A real query never does.
-- It only closes connections, it touches no data. Without pg_cron (e.g. a plain server) nothing happens.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('lms_end_stuck_pooler_connections', '* * * * *', $job$
      SELECT pg_terminate_backend(pid) FROM pg_stat_activity
       WHERE application_name = 'Supavisor' AND state = 'active' AND wait_event = 'ClientRead'
         AND pid <> pg_backend_pid() AND now() - state_change > interval '45 seconds'
    $job$);
  END IF;
END $$;

-- ── Flashcards ──────────────────────────────────────────────────────────────
-- A deck per subject. Staff add cards (question on the front, answer on the back); hidden cards are archived.
CREATE TABLE IF NOT EXISTS flashcards (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  subject_id  bigint      NOT NULL REFERENCES subjects(id),
  front       text        NOT NULL CHECK (length(front) BETWEEN 1 AND 500),
  back        text        NOT NULL CHECK (length(back) BETWEEN 1 AND 1000),
  sort        integer     NOT NULL DEFAULT 0,
  archived    boolean     NOT NULL DEFAULT false,
  created_by  bigint      REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS flashcards_subject ON flashcards (subject_id, sort, id);
CREATE OR REPLACE TRIGGER flashcards_no_delete BEFORE DELETE ON flashcards FOR EACH ROW EXECUTE FUNCTION forbid_delete();

-- Each student's place with each card (Leitner boxes): "I know it" moves a card up a box and further away
-- (box 1-5: 1, 3, 7, 14, 30 days); "Review again" puts it in box 0, back in 10 minutes.
CREATE TABLE IF NOT EXISTS flashcard_progress (
  user_id   bigint      NOT NULL REFERENCES users(id),
  card_id   bigint      NOT NULL REFERENCES flashcards(id),
  box       integer     NOT NULL DEFAULT 0,
  due_at    timestamptz NOT NULL DEFAULT now(),
  reviews   integer     NOT NULL DEFAULT 0,
  last_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, card_id)
);
ALTER TABLE flashcard_progress DROP CONSTRAINT IF EXISTS flashcard_progress_box_check;
ALTER TABLE flashcard_progress ADD CONSTRAINT flashcard_progress_box_check CHECK (box BETWEEN 0 AND 5);
CREATE INDEX IF NOT EXISTS flashcard_progress_due ON flashcard_progress (user_id, due_at);
CREATE OR REPLACE TRIGGER flashcard_progress_no_delete BEFORE DELETE ON flashcard_progress FOR EACH ROW EXECUTE FUNCTION forbid_delete();

-- ── Written answers in exams ────────────────────────────────────────────────
-- 'short' and 'long' questions: the student types the answer; staff give the marks later. options and correct
-- stay empty arrays; model_answer is a guide for the marker and is never sent to students.
ALTER TABLE exam_questions DROP CONSTRAINT IF EXISTS exam_questions_kind_check;
ALTER TABLE exam_questions ADD CONSTRAINT exam_questions_kind_check CHECK (kind IN ('single', 'multi', 'truefalse', 'short', 'long'));
ALTER TABLE exam_questions ADD COLUMN IF NOT EXISTS model_answer text;
-- written: marks given per written question {"question id": marks}. needs_marking: some written answer has no mark yet.
ALTER TABLE exam_attempts ADD COLUMN IF NOT EXISTS written       jsonb       NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE exam_attempts ADD COLUMN IF NOT EXISTS needs_marking boolean     NOT NULL DEFAULT false;
ALTER TABLE exam_attempts ADD COLUMN IF NOT EXISTS marked_by     bigint      REFERENCES users(id);
ALTER TABLE exam_attempts ADD COLUMN IF NOT EXISTS marked_at     timestamptz;
CREATE INDEX IF NOT EXISTS exam_attempts_marking ON exam_attempts (activity_id) WHERE needs_marking;

-- Public course overview (about, what you will learn, who it is for, curriculum headings...), shown on /courses/[id].
-- Filled once from the institute's own almidrar.com course pages by scripts/import-course-overviews.mjs; never overwrites.
ALTER TABLE courses ADD COLUMN IF NOT EXISTS overview jsonb NOT NULL DEFAULT '{}'::jsonb;

-- ── Phone notifications (web push) ─────────────────────────────────────────
-- One row per device that allowed notifications. A device the push service no longer knows is switched off
-- (disabled), never deleted. endpoint is only ever a known push service (checked in src/lib/push.ts).
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id          bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     bigint      NOT NULL REFERENCES users(id),
  endpoint    text        NOT NULL UNIQUE CHECK (length(endpoint) <= 1000),
  p256dh      text        NOT NULL CHECK (length(p256dh) <= 200),
  auth        text        NOT NULL CHECK (length(auth) <= 100),
  device      text        NOT NULL DEFAULT '' CHECK (length(device) <= 200),
  -- The browser's device cookie: a push goes only to a device where this person is signed in right now,
  -- so after a sign-out on a shared phone the next person never sees the last one's notifications.
  device_id   text        NOT NULL DEFAULT '' CHECK (length(device_id) <= 64),
  disabled    boolean     NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  last_ok_at  timestamptz
);
CREATE INDEX IF NOT EXISTS push_subscriptions_user ON push_subscriptions (user_id) WHERE NOT disabled;
-- 'app' = our Android app (Firebase): endpoint is 'fcm:' + its token, p256dh/auth are unused ('-').
ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'web' CHECK (kind IN ('web', 'app'));
CREATE OR REPLACE TRIGGER push_subscriptions_no_delete BEFORE DELETE ON push_subscriptions FOR EACH ROW EXECUTE FUNCTION forbid_delete();
-- Timed reminders (a class about to start, an exam opening) are sent once per person: key = what it was for.
CREATE TABLE IF NOT EXISTS push_sent (
  user_id bigint      NOT NULL REFERENCES users(id),
  key     text        NOT NULL CHECK (length(key) <= 100),
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, key)
);
CREATE OR REPLACE TRIGGER push_sent_no_delete BEFORE DELETE ON push_sent FOR EACH ROW EXECUTE FUNCTION forbid_delete();

-- Reminders a student has seen. A mark is a short hash of what the reminder says, so a changed one counts as new.
CREATE TABLE IF NOT EXISTS reminders_read (
  user_id bigint      NOT NULL REFERENCES users(id),
  mark    text        NOT NULL CHECK (length(mark) = 16),
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, mark)
);
CREATE OR REPLACE TRIGGER reminders_read_no_delete BEFORE DELETE ON reminders_read FOR EACH ROW EXECUTE FUNCTION forbid_delete();

-- What the office changed for a student (payment recorded, added to a course, class moved): sent to the phone
-- at once and shown for 3 days under "For you". The newest per `about` is shown.
CREATE TABLE IF NOT EXISTS student_updates (
  id         bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    bigint      NOT NULL REFERENCES users(id),
  about      text        NOT NULL CHECK (length(about) BETWEEN 1 AND 60),
  cat        text        NOT NULL CHECK (cat IN ('class', 'exam', 'result', 'letter', 'access', 'fees', 'help')),
  title      text        NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
  body       text        NOT NULL DEFAULT '' CHECK (length(body) <= 300),
  url        text        NOT NULL CHECK (url LIKE '/%' AND url NOT LIKE '//%' AND length(url) <= 200),
  batch_id   bigint      REFERENCES batches(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS student_updates_user ON student_updates (user_id, created_at DESC);
CREATE OR REPLACE TRIGGER student_updates_no_delete BEFORE DELETE ON student_updates FOR EACH ROW EXECUTE FUNCTION forbid_delete();

-- Notes, pictures and links a student opened (first and last time, how often), for the activity report.
CREATE TABLE IF NOT EXISTS file_views (
  user_id     bigint      NOT NULL REFERENCES users(id),
  activity_id bigint      NOT NULL REFERENCES activities(id),
  first_at    timestamptz NOT NULL DEFAULT now(),
  last_at     timestamptz NOT NULL DEFAULT now(),
  times       integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (user_id, activity_id)
);
CREATE INDEX IF NOT EXISTS file_views_activity_idx ON file_views(activity_id);
CREATE OR REPLACE TRIGGER file_views_no_delete BEFORE DELETE ON file_views FOR EACH ROW EXECUTE FUNCTION forbid_delete();

-- Which trainer login an instructor's profile belongs to: a batch's page shows the profiles of the teachers ticked in that batch.
ALTER TABLE instructors ADD COLUMN IF NOT EXISTS user_id bigint REFERENCES users(id);
CREATE INDEX IF NOT EXISTS instructors_user_idx ON instructors(user_id) WHERE user_id IS NOT NULL;

-- Voices of our learners (home_content, kind 'review'): an optional video with its picture, and 0 stars = no stars given.
ALTER TABLE home_content ADD COLUMN IF NOT EXISTS video_key text;
ALTER TABLE home_content ADD COLUMN IF NOT EXISTS image_key text;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'home_content_stars' AND conrelid = 'home_content'::regclass) THEN
    ALTER TABLE home_content DROP CONSTRAINT IF EXISTS home_content_rating_check;
    ALTER TABLE home_content ADD CONSTRAINT home_content_stars CHECK (rating BETWEEN 0 AND 5);
  END IF;
END $$;

-- Blogs. The text is kept in simple marks (## heading, - list, **bold**), never as HTML. Deleted = archived; rows are kept.
CREATE TABLE IF NOT EXISTS blog_posts (
  id           bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug         text        NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{1,160}$'),
  title        text        NOT NULL,
  category     text        NOT NULL DEFAULT '',
  author       text        NOT NULL DEFAULT '',
  excerpt      text        NOT NULL DEFAULT '',
  body         text        NOT NULL,
  image_key    text,
  published_at timestamptz NOT NULL DEFAULT now(),
  visible      boolean     NOT NULL DEFAULT true,
  archived     boolean     NOT NULL DEFAULT false,
  created_by   bigint      REFERENCES users(id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS blog_posts_public_idx ON blog_posts(published_at DESC, id DESC) WHERE visible AND NOT archived;
CREATE OR REPLACE TRIGGER blog_posts_no_delete BEFORE DELETE ON blog_posts FOR EACH ROW EXECUTE FUNCTION forbid_delete();

-- ── Organizations (ready for more than one institute) ──────────────────────
-- Every row belongs to an institute. Today there is one: Al Midrar (id 1), and every row, old and new, is
-- Al Midrar's by default. Nothing reads org_id yet; when a second institute joins, queries and access rules
-- will be limited to the person's own institute (see HANDOFF). Rows are never deleted.
CREATE TABLE IF NOT EXISTS organizations (
  id         bigint      GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  name       text        NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
  slug       text        NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{2,40}$'),
  active     boolean     NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO organizations (id, name, slug) VALUES (1, 'Al Midrar Institute', 'almidrar') ON CONFLICT (id) DO NOTHING;
SELECT setval(pg_get_serial_sequence('organizations', 'id'), GREATEST((SELECT max(id) FROM organizations), 1));
CREATE OR REPLACE TRIGGER organizations_no_delete BEFORE DELETE ON organizations FOR EACH ROW EXECUTE FUNCTION forbid_delete();
-- ── Two-step sign-in for staff ──────────────────────────────────────────────
-- The authenticator key is sealed with DATA_KEY and backup codes are stored only as hashes.
CREATE TABLE IF NOT EXISTS two_step (
  user_id   bigint      PRIMARY KEY REFERENCES users(id),
  secret    text,
  on_at     timestamptz,
  last_step bigint      NOT NULL DEFAULT 0,
  codes     jsonb       NOT NULL DEFAULT '[]'::jsonb,
  due_at    timestamptz
);
CREATE OR REPLACE TRIGGER two_step_no_delete BEFORE DELETE ON two_step FOR EACH ROW EXECUTE FUNCTION forbid_delete();
-- Short-lived, like sessions: old rows are cleared.
CREATE TABLE IF NOT EXISTS login_steps (
  token_hash text        PRIMARY KEY,
  user_id    bigint      NOT NULL REFERENCES users(id),
  purpose    text        NOT NULL CHECK (purpose IN ('code', 'setup', 'change')),
  secret     text,
  client     text        NOT NULL DEFAULT '',
  pw_tag     text        NOT NULL,
  done       boolean     NOT NULL DEFAULT false,
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS trusted_devices (
  token_hash text        PRIMARY KEY,
  user_id    bigint      NOT NULL REFERENCES users(id),
  pw_tag     text        NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS trusted_devices_user_idx ON trusted_devices(user_id);

-- For every student at once, whatever their course: an orientation on the office's own Zoom link, or a notice.
CREATE TABLE IF NOT EXISTS announcements (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title      text        NOT NULL CHECK (length(title) BETWEEN 2 AND 120),
  body       text        NOT NULL DEFAULT '' CHECK (length(body) <= 600),
  start_at   timestamptz,
  link       text        NOT NULL DEFAULT '' CHECK (link = '' OR link ~ '^https://([a-z0-9-]+[.])*zoom[.]us/j/[0-9]{9,12}([?]pwd=[A-Za-z0-9._-]+)?$'),
  meeting    text        NOT NULL DEFAULT '',
  until      timestamptz NOT NULL,
  archived   boolean     NOT NULL DEFAULT false,
  created_by bigint      REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((start_at IS NULL) = (link = ''))
);
CREATE INDEX IF NOT EXISTS announcements_until_idx ON announcements(until) WHERE NOT archived;
CREATE OR REPLACE TRIGGER announcements_no_delete BEFORE DELETE ON announcements FOR EACH ROW EXECUTE FUNCTION forbid_delete();

-- Campaign pages of the website (an Umrah trip, an event, a product). `data` is checked by lib/campaign.ts on every save.
CREATE TABLE IF NOT EXISTS campaigns (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title      text        NOT NULL CHECK (length(title) BETWEEN 2 AND 80),
  image_key  text,
  data       jsonb       NOT NULL DEFAULT '{}'::jsonb,
  show_until date,
  visible    boolean     NOT NULL DEFAULT false,
  sort       integer     NOT NULL DEFAULT 0,
  archived   boolean     NOT NULL DEFAULT false,
  created_by bigint      REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE TRIGGER campaigns_no_delete BEFORE DELETE ON campaigns FOR EACH ROW EXECUTE FUNCTION forbid_delete();

-- The office's weekly timetable: every save is a new row, the newest one that is not archived is in use.
CREATE TABLE IF NOT EXISTS timetables (
  id         bigserial PRIMARY KEY,
  name       text NOT NULL,                    -- the file it was read from (the file itself is never kept)
  classes    jsonb NOT NULL,                   -- [{day, time, course, semester, subject, teacher, ta, batchId, subjectId}]
  archived   boolean NOT NULL DEFAULT false,
  created_by bigint REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE TRIGGER timetables_no_delete BEFORE DELETE ON timetables FOR EACH ROW EXECUTE FUNCTION forbid_delete();

-- What a student wrote in a live class. Only that student can read it in the LMS.
CREATE TABLE IF NOT EXISTS class_notes (
  user_id     bigint      NOT NULL REFERENCES users(id),
  activity_id bigint      NOT NULL REFERENCES activities(id),
  body        text        NOT NULL DEFAULT '' CHECK (length(body) <= 20000),
  rev         integer     NOT NULL DEFAULT 1,        -- goes up with every save, so two devices never overwrite each other
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, activity_id)
);
CREATE OR REPLACE TRIGGER class_notes_no_delete BEFORE DELETE ON class_notes FOR EACH ROW EXECUTE FUNCTION forbid_delete();

-- org_id on every other table (also tables added later, since this runs on every start). Kept near the end.
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> 'organizations' LOOP
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                    WHERE table_schema = current_schema() AND table_name = t.tablename AND column_name = 'org_id') THEN
      EXECUTE format('ALTER TABLE %I ADD COLUMN org_id bigint NOT NULL DEFAULT 1 REFERENCES organizations(id)', t.tablename);
    END IF;
  END LOOP;
END $$;

-- The record of who did what can only grow; who taught what is switched off, never erased.
CREATE OR REPLACE TRIGGER audit_log_no_change BEFORE UPDATE OR DELETE ON audit_log FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE OR REPLACE TRIGGER batch_trainers_no_delete BEFORE DELETE ON batch_trainers FOR EACH ROW EXECUTE FUNCTION forbid_delete();
CREATE OR REPLACE TRIGGER subject_trainers_no_delete BEFORE DELETE ON subject_trainers FOR EACH ROW EXECUTE FUNCTION forbid_delete();

-- Occasions: for a few days petals, crescents or lanterns fall when the LMS opens, with a small note. Off until an admin
-- switches one on; nothing is ever added or switched on by itself.
CREATE TABLE IF NOT EXISTS occasions (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title      text        NOT NULL CHECK (length(title) BETWEEN 2 AND 60),
  note       text        NOT NULL DEFAULT '' CHECK (length(note) <= 240),
  effect     text        NOT NULL CHECK (effect IN ('petals', 'leaves', 'moon', 'lanterns', 'confetti', 'none')),
  link       text        NOT NULL DEFAULT '',
  button     text        NOT NULL DEFAULT '',
  starts     date        NOT NULL,
  ends       date        NOT NULL CHECK (ends >= starts),
  visible    boolean     NOT NULL DEFAULT false,
  archived   boolean     NOT NULL DEFAULT false,
  created_by bigint      REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE TRIGGER occasions_no_delete BEFORE DELETE ON occasions FOR EACH ROW EXECUTE FUNCTION forbid_delete();

-- ── Supabase only: close its automatic public API ───────────────────────────
-- Supabase publishes every table in "public" through a web API for the roles anon/authenticated.
-- This app talks to Postgres directly and never uses that API, so those roles get no rights at all,
-- and row level security is on (with no policies) as a second lock. Plain Postgres has no such roles: skipped.
-- Kept last in this file, so every table (also ones added later) gets the lock.
DO $$
DECLARE t record;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated';
    EXECUTE 'REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated';
    EXECUTE 'REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated';
    FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
    END LOOP;
  END IF;
END $$;
