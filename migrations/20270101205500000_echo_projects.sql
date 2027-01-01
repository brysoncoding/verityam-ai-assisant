-- Up Migration
CREATE TABLE echo_project (
  owner_id text NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  id uuid NOT NULL,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  instructions text NOT NULL DEFAULT '',
  color text NOT NULL DEFAULT '#3B82F6',
  icon text NOT NULL DEFAULT 'folder',
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (owner_id, id)
);

ALTER TABLE echo_conversation
  ADD COLUMN project_id uuid,
  ADD CONSTRAINT echo_conversation_project_fk FOREIGN KEY (owner_id, project_id)
    REFERENCES echo_project (owner_id, id),
  ADD CONSTRAINT echo_conversation_project_root CHECK (root_id IS NULL OR project_id IS NULL);

-- Only roots own a project assignment; branch context inherits it from the root.
CREATE INDEX echo_conversation_project_idx ON echo_conversation
  (owner_id, project_id, state, pinned DESC, updated_at DESC, id DESC) WHERE root_id IS NULL;
