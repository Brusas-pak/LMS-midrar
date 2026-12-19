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
INSERT INTO home_content (kind,title,body,sort) SELECT 'faq',v.t,v.b,v.s FROM (VALUES ('What courses does Al Midrar offer?','Islamic studies, Arabic, Quran and tajweed, and personal development programmes, for every level. Some are diplomas with semesters, others are short courses.',1),('How do I register for a course?','Press Join LMS and create your account, then choose a course and enrol with our team on WhatsApp or by phone. Once enrolled, the course opens in your account.',2),('Are there separate arrangements for men and women?','Yes. Classes and events have suitable arrangements for both, so everyone can learn in comfort and privacy.',3),('Can I study online from anywhere?','Yes. Live classes, recordings, exams and certificates are all in the portal, so you can learn from anywhere in the world.',4),('Do you teach Arabic?','Yes. The Diploma in Arabic Language and Applicative Quranic Arabic help you read Arabic and understand the Quran more deeply.',5),('Does Al Midrar offer counseling?','Yes. Faith-based counseling for marriage, family, career and personal matters. Book a session on the Counseling page.',6)) AS v(t,b,s)
  WHERE NOT EXISTS (SELECT 1 FROM home_content WHERE kind='faq');
INSERT INTO home_content (kind,title,extra,sort) SELECT 'video',v.t,v.e,v.s FROM (VALUES ('Duniya Me Allah Se Mulaqat Ka Shauk Hai?','KmctxwhCyuQ',1),('Zindagi Tumhara Faisla Hai Beta','Fjt4HCoGPLw',2),('Understanding Your Enemies | Podcast 19','TZftOEDoGMM',3),('The Secret to Self-Control & Inner Battle | Podcast 17','Qv-5yyy6o98',4),('Madarsay ka bacha aur kamyabi ka mayar','Of3sW25nIJk',5),('Logon Ki Selection','xUktTri9IV4',6),('Ghulami and Price of Independence | Podcast 20','jiMGcy6raYo',7),('When Life Hits You | Podcast 21','fwNDsTLs1Tg',8)) AS v(t,e,s)
  WHERE NOT EXISTS (SELECT 1 FROM home_content WHERE kind='video');

-- ── Supabase only: close its automatic public API ───────────────────────────
-- Supabase publishes every table in "public" through a web API for the roles anon/authenticated.
-- This app talks to Postgres directly and never uses that API, so those roles get no rights at all,
-- and row level security is on (with no policies) as a second lock. Plain Postgres has no such roles: skipped.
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
