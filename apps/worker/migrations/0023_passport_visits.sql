-- An optional visit mark, no location, time or activity history. Keep the
-- original two-column passport compatible with already deployed workers.
CREATE TABLE passport_visits (
  user_id INTEGER NOT NULL,
  place_id INTEGER NOT NULL,
  PRIMARY KEY(user_id,place_id),
  FOREIGN KEY(user_id,place_id) REFERENCES passport(user_id,place_id) ON DELETE CASCADE
) WITHOUT ROWID;
CREATE INDEX ratings_passport ON ratings(user_id,place_id)
  WHERE status='published' AND length(trim(text))>0;
