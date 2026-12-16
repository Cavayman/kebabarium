-- Validate the first tap when a combo spans consecutive save batches.
ALTER TABLE players ADD COLUMN combo_run INTEGER NOT NULL DEFAULT 0;
