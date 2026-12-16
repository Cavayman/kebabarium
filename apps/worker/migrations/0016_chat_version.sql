-- A single access check can tell a member whether the latest window needs refreshing.
ALTER TABLE friend_groups ADD COLUMN chat_version INTEGER NOT NULL DEFAULT 0;
CREATE TRIGGER room_chat_insert AFTER INSERT ON room_messages BEGIN
  UPDATE friend_groups SET chat_version=chat_version+1 WHERE id=NEW.group_id;
END;
CREATE TRIGGER room_chat_delete AFTER DELETE ON room_messages BEGIN
  UPDATE friend_groups SET chat_version=chat_version+1 WHERE id=OLD.group_id;
END;
CREATE TRIGGER room_chat_update AFTER UPDATE ON room_messages BEGIN
  UPDATE friend_groups SET chat_version=chat_version+1 WHERE id IN (OLD.group_id, NEW.group_id);
END;
