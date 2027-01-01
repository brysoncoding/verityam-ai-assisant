-- Up Migration
CREATE TABLE echo_memory (
  owner_id text NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  id uuid NOT NULL,
  conversation_id uuid,
  project_id uuid,
  content text NOT NULL CHECK (char_length(content) BETWEEN 1 AND 1200),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (owner_id, id),
  CHECK (conversation_id IS NULL OR project_id IS NULL),
  FOREIGN KEY (owner_id, conversation_id) REFERENCES echo_conversation (owner_id, id) ON DELETE CASCADE,
  FOREIGN KEY (owner_id, project_id) REFERENCES echo_project (owner_id, id) ON DELETE CASCADE
);

CREATE INDEX echo_memory_conversation_idx ON echo_memory (owner_id, conversation_id) WHERE conversation_id IS NOT NULL;
CREATE INDEX echo_memory_project_idx ON echo_memory (owner_id, project_id) WHERE project_id IS NOT NULL;
