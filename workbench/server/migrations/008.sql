ALTER TABLE jobs ADD COLUMN source_required BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE article_lines DROP CONSTRAINT article_lines_check;
ALTER TABLE article_lines ADD COLUMN author_label TEXT NOT NULL DEFAULT '';
UPDATE article_lines l SET author_label=u.name FROM users u WHERE l.author_id=u.id;
CREATE TABLE wechat_bindings (
 app_id TEXT NOT NULL, open_id TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES users(id),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(app_id,open_id), UNIQUE(user_id,app_id)
);
CREATE TABLE wechat_nonces (nonce TEXT PRIMARY KEY, expires_at TIMESTAMPTZ NOT NULL);
