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
  CHECK (kind IN ('pdf', 'image', 'video', 'audio', 'document', 'link', 'live'));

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

CREATE TABLE IF NOT EXISTS audit_log (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id   bigint REFERENCES users(id),
  action    text        NOT NULL,
  entity    text        NOT NULL,
  entity_id bigint,
  detail    jsonb       NOT NULL DEFAULT '{}'::jsonb,
  at        timestamptz NOT NULL DEFAULT now()
);
