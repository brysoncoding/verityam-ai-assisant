-- Up Migration
CREATE TABLE echo_project_lookup (
  owner_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL,
  project_id uuid NOT NULL,
  reply_id uuid NOT NULL,
  matches integer NOT NULL CHECK (matches BETWEEN 0 AND 3),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (owner_id, id),
  FOREIGN KEY (owner_id, conversation_id) REFERENCES echo_conversation (owner_id, id) ON DELETE CASCADE,
  FOREIGN KEY (owner_id, project_id) REFERENCES echo_project (owner_id, id) ON DELETE CASCADE
);

CREATE INDEX echo_project_lookup_activity_idx ON echo_project_lookup (owner_id, conversation_id, created_at DESC, id DESC);
