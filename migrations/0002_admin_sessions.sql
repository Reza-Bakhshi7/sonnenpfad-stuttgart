-- Open sessions of the admin page; id is the hash of the cookie.
CREATE TABLE IF NOT EXISTS admin_sessions (
  id TEXT PRIMARY KEY,
  created INTEGER NOT NULL,
  last INTEGER NOT NULL
);
