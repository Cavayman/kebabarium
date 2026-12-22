-- Only reviewed additions get a source key. Existing catalogue records stay unchanged.
ALTER TABLE places ADD COLUMN discovery_key TEXT;
ALTER TABLE places ADD COLUMN discovery_review TEXT;
CREATE UNIQUE INDEX places_discovery_key ON places(discovery_key) WHERE discovery_key IS NOT NULL;
