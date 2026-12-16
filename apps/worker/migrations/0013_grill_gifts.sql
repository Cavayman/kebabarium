-- Lifetime shop grants are added to spendable balance only. Purchases still count once.
ALTER TABLE players ADD COLUMN shop_credit INTEGER NOT NULL DEFAULT 0 CHECK(shop_credit >= 0);
ALTER TABLE players ADD COLUMN badge TEXT;
