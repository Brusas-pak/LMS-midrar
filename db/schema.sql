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

CREATE TABLE IF NOT EXISTS audit_log (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id   bigint REFERENCES users(id),
  action    text        NOT NULL,
  entity    text        NOT NULL,
  entity_id bigint,
  detail    jsonb       NOT NULL DEFAULT '{}'::jsonb,
  at        timestamptz NOT NULL DEFAULT now()
);
