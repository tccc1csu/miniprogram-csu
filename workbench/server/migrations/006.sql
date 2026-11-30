ALTER TABLE tasks ADD COLUMN source_url TEXT NOT NULL DEFAULT '';
CREATE TABLE request_keys (
 user_id TEXT NOT NULL REFERENCES users(id),
 key TEXT NOT NULL,
 digest TEXT NOT NULL,
 result JSONB NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,key)
);
