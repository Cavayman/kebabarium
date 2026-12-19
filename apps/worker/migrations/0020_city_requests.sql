CREATE TABLE city_requests (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  country TEXT NOT NULL,
  city_key TEXT NOT NULL,
  city TEXT NOT NULL
);
CREATE INDEX city_requests_by_city ON city_requests(country, city_key);
CREATE TABLE city_decisions (
  country TEXT NOT NULL,
  city_key TEXT NOT NULL,
  approved INTEGER NOT NULL CHECK(approved IN (0,1)),
  PRIMARY KEY(country, city_key)
) WITHOUT ROWID;
