-- SQLite schema for the demo. data/app.db is gitignored.
PRAGMA journal_mode=WAL;

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  zhihu_uid     TEXT UNIQUE NOT NULL,   -- int64 stored as TEXT (JS safe integer issue)
  hash_id       TEXT,
  name          TEXT,
  avatar        TEXT,
  created_at    TEXT NOT NULL,
  last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS projects (
  id            TEXT PRIMARY KEY,       -- random uuid
  code          TEXT UNIQUE NOT NULL,   -- 6-char Crockford Base32, no 0/O/1/I
  owner_type    TEXT NOT NULL DEFAULT 'anon',  -- anon | user
  owner_id      TEXT NOT NULL,          -- project id for anon, user id for user
  state_json    TEXT NOT NULL,
  version       INTEGER NOT NULL DEFAULT 1,
  updated_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_projects_owner ON projects(owner_type, owner_id, updated_at);

CREATE TABLE IF NOT EXISTS sessions (
  id               TEXT PRIMARY KEY,    -- random 32 bytes; only this goes in the cookie
  user_id          INTEGER NOT NULL,
  access_token     TEXT,                -- server only; never sent to browser
  token_expires_at TEXT,
  expires_at       TEXT NOT NULL,
  created_at       TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS oauth_state (
  state             TEXT PRIMARY KEY,   -- one-time tx, 10 minutes
  pending_user_id   INTEGER,
  pending_session_id TEXT,
  created_at        TEXT NOT NULL,
  used_at           TEXT
);
