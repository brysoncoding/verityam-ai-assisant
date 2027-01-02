-- Up Migration
CREATE TABLE echo_memory_preferences (
  owner_id text PRIMARY KEY REFERENCES "user" ("id") ON DELETE CASCADE,
  suggest boolean NOT NULL DEFAULT false
);
