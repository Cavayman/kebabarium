CREATE TABLE room_photos (
 group_id TEXT PRIMARY KEY REFERENCES friend_groups(id) ON DELETE CASCADE,
 photo TEXT NOT NULL CHECK(length(photo)<=44000)
);
