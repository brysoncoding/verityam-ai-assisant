-- Up Migration
CREATE TABLE echo_conversation (
  owner_id text NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  id uuid NOT NULL,
  title text NOT NULL,
  messages jsonb NOT NULL CHECK (jsonb_typeof(messages) = 'array'),
  state text NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'archived', 'deleted')),
  pinned boolean NOT NULL DEFAULT false,
  saved boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  last_write_id uuid,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at timestamptz,
  PRIMARY KEY (owner_id, id),
  CHECK ((state = 'deleted') = (deleted_at IS NOT NULL))
);

CREATE INDEX echo_conversation_history_idx
  ON echo_conversation (owner_id, state, pinned DESC, updated_at DESC, id DESC);
