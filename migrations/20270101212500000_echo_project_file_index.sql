-- Up Migration
ALTER TABLE echo_project_file ADD COLUMN indexed_at timestamptz, ADD COLUMN index_attempted_at timestamptz;
CREATE INDEX echo_pending_file_index ON echo_project_file (index_attempted_at NULLS FIRST, created_at) WHERE ready AND indexed_at IS NULL;

CREATE TABLE echo_project_file_chunk (
  owner_id text NOT NULL,
  project_id uuid NOT NULL,
  file_id uuid NOT NULL,
  position integer NOT NULL CHECK (position >= 0),
  content text NOT NULL,
  terms tsvector GENERATED ALWAYS AS (to_tsvector('english'::regconfig, content)) STORED,
  PRIMARY KEY (owner_id, project_id, file_id, position),
  FOREIGN KEY (owner_id, project_id, file_id) REFERENCES echo_project_file (owner_id, project_id, id) ON DELETE CASCADE
);
CREATE INDEX echo_file_chunk_terms ON echo_project_file_chunk USING gin (terms);
