-- Up Migration
CREATE TABLE echo_reply_style (
  owner_id text PRIMARY KEY REFERENCES "user" ("id") ON DELETE CASCADE,
  style jsonb NOT NULL CHECK (jsonb_typeof(style) = 'object')
);
