CREATE TABLE friend_groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  owner_id INTEGER NOT NULL REFERENCES users(id),
  invite TEXT NOT NULL UNIQUE,
  locked INTEGER NOT NULL DEFAULT 0 CHECK(locked IN (0,1))
);
CREATE INDEX friend_owner ON friend_groups(owner_id);
CREATE TABLE friend_members (
  group_id TEXT NOT NULL REFERENCES friend_groups(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  PRIMARY KEY(group_id,user_id)
);
CREATE INDEX friend_user ON friend_members(user_id);
CREATE TABLE friend_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  place_id INTEGER NOT NULL REFERENCES places(id),
  stars INTEGER CHECK(stars BETWEEN 1 AND 5),
  note TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(group_id,user_id,place_id),
  FOREIGN KEY(group_id,user_id) REFERENCES friend_members(group_id,user_id) ON DELETE CASCADE
);
CREATE INDEX friend_board ON friend_posts(group_id,updated_at);
