ALTER TABLE friend_groups ADD COLUMN slug TEXT;
CREATE UNIQUE INDEX friend_slug ON friend_groups(slug) WHERE slug IS NOT NULL;
CREATE INDEX friend_by_user ON friend_members(user_id,group_id);
CREATE TABLE guest_limits (
  ip TEXT PRIMARY KEY, day TEXT NOT NULL, n INTEGER NOT NULL
);
CREATE TABLE players (
  user_id INTEGER PRIMARY KEY REFERENCES users(id),
  cuts INTEGER NOT NULL DEFAULT 0,
  skin INTEGER NOT NULL DEFAULT 0,
  revision INTEGER NOT NULL DEFAULT 0,
  tick INTEGER NOT NULL DEFAULT (unixepoch()),
  credit INTEGER NOT NULL DEFAULT 16
);
CREATE TABLE passport (
  user_id INTEGER NOT NULL REFERENCES users(id),
  place_id INTEGER NOT NULL REFERENCES places(id),
  PRIMARY KEY(user_id,place_id)
);
CREATE TABLE outings (
  id INTEGER PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES friend_groups(id),
  host INTEGER NOT NULL REFERENCES users(id),
  place_id INTEGER NOT NULL REFERENCES places(id),
  starts INTEGER NOT NULL,
  title TEXT NOT NULL
);
CREATE INDEX outing_room ON outings(group_id, starts);
CREATE TABLE attendance (
  outing INTEGER NOT NULL REFERENCES outings(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  PRIMARY KEY(outing,user_id)
);
CREATE TABLE shares (
  id INTEGER PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES friend_groups(id),
  payer INTEGER NOT NULL REFERENCES users(id),
  debtor INTEGER NOT NULL REFERENCES users(id),
  nonce TEXT NOT NULL,
  cents INTEGER NOT NULL CHECK(cents>0),
  label TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','accepted','paid','declined')),
  created INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX shares_room ON shares(group_id,state,id);
CREATE UNIQUE INDEX share_once ON shares(group_id,payer,debtor,nonce);
CREATE TABLE room_messages (
  id INTEGER PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES friend_groups(id),
  author INTEGER NOT NULL REFERENCES users(id),
  message TEXT NOT NULL,
  created INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX messages_room ON room_messages(group_id,id);
CREATE INDEX messages_author ON room_messages(author,created);
CREATE INDEX place_move ON places(moved_to_place_id);
