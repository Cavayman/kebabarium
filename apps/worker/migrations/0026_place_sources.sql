-- One row per open-data record an administrator confirmed for a place. Several sources can confirm the same place.
CREATE TABLE place_sources (
  id INTEGER PRIMARY KEY,
  place_id INTEGER NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  ref TEXT NOT NULL,
  version TEXT,
  hours TEXT,
  phone TEXT,
  website TEXT,
  social TEXT,
  reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TEXT NOT NULL,
  UNIQUE (source, ref)
);
CREATE INDEX place_sources_place ON place_sources(place_id);
