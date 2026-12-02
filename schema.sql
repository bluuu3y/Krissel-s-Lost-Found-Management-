-- Krissel's Lost and Found Management — D1 schema
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS person (
  person_id      INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name      TEXT NOT NULL,
  contact_number TEXT NOT NULL,
  person_type    TEXT NOT NULL CHECK (person_type IN ('Student','Teacher','Staff','Guest'))
);

-- Login credentials (kept separate from PERSON)
CREATE TABLE IF NOT EXISTS account (
  account_id    INTEGER PRIMARY KEY AUTOINCREMENT,
  person_id     INTEGER NOT NULL UNIQUE REFERENCES person(person_id) ON DELETE CASCADE,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS session (
  token      TEXT PRIMARY KEY,
  person_id  INTEGER NOT NULL REFERENCES person(person_id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS item (
  item_id     INTEGER PRIMARY KEY AUTOINCREMENT,
  person_id   INTEGER NOT NULL REFERENCES person(person_id) ON DELETE CASCADE,
  item_status TEXT NOT NULL CHECK (item_status IN ('Lost','Found','Claimed','Returned')),
  item_name   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS claim (
  claim_id   INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id    INTEGER NOT NULL REFERENCES item(item_id) ON DELETE CASCADE,
  person_id  INTEGER NOT NULL REFERENCES person(person_id) ON DELETE CASCADE,
  claim_date TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_item_person  ON item(person_id);
CREATE INDEX IF NOT EXISTS idx_claim_item   ON claim(item_id);
CREATE INDEX IF NOT EXISTS idx_claim_person ON claim(person_id);
