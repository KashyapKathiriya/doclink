CREATE TABLE IF NOT EXISTS users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- The name readers see. Accounts made before it existed have an empty one.
ALTER TABLE users ADD COLUMN IF NOT EXISTS name text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS documents (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id   uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  name       text NOT NULL,
  size       integer NOT NULL CHECK (size > 0),
  page_count integer,
  ready      boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS documents_owner ON documents (owner_id);

CREATE TABLE IF NOT EXISTS document_parts (
  document_id uuid NOT NULL REFERENCES documents ON DELETE CASCADE,
  idx         integer NOT NULL,
  data        bytea NOT NULL,
  PRIMARY KEY (document_id, idx)
);

CREATE TABLE IF NOT EXISTS links (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id    uuid NOT NULL REFERENCES documents ON DELETE CASCADE,
  token          text NOT NULL UNIQUE,
  label          text NOT NULL,
  passcode_hash  text,
  expires_at     timestamptz,
  revoked_at     timestamptz,
  allow_download boolean NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS links_document ON links (document_id);

CREATE TABLE IF NOT EXISTS views (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  link_id      uuid NOT NULL REFERENCES links ON DELETE CASCADE,
  key_hash     text NOT NULL UNIQUE,
  recorded     boolean NOT NULL DEFAULT true,
  device       text NOT NULL,
  started_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS views_link ON views (link_id);

CREATE TABLE IF NOT EXISTS view_pages (
  view_id uuid NOT NULL REFERENCES views ON DELETE CASCADE,
  page    integer NOT NULL,
  seconds integer NOT NULL,
  PRIMARY KEY (view_id, page)
);

CREATE TABLE IF NOT EXISTS reports (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  link_id    uuid NOT NULL REFERENCES links ON DELETE CASCADE,
  reason     text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Counters live in the database so that every server instance shares them.
CREATE TABLE IF NOT EXISTS rate_limits (
  key      text PRIMARY KEY,
  count    integer NOT NULL,
  reset_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);
CREATE INDEX IF NOT EXISTS views_link_started ON views (link_id, started_at DESC);
CREATE INDEX IF NOT EXISTS reports_link ON reports (link_id);

-- The shared demo account. Only the engine can create it.
ALTER TABLE users ADD COLUMN IF NOT EXISTS demo boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS users_demo ON users (demo) WHERE demo;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS seeded_at timestamptz;
