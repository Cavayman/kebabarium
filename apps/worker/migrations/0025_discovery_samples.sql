-- Private review batches. No public cities, paid jobs or live places are created.
CREATE TABLE discovery_samples (
  slug TEXT PRIMARY KEY,
  sample TEXT NOT NULL CHECK (json_valid(sample))
);
