-- Up Migration
CREATE TABLE echo_wikipedia_lookup (
  owner_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL,
  outcome text NOT NULL DEFAULT 'started' CHECK (outcome IN ('started', 'completed', 'failed')),
  matches integer CHECK (matches BETWEEN 0 AND 5),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (owner_id, id),
  FOREIGN KEY (owner_id, conversation_id) REFERENCES echo_conversation (owner_id, id) ON DELETE CASCADE
);

CREATE INDEX echo_wikipedia_lookup_activity_idx ON echo_wikipedia_lookup (owner_id, conversation_id, created_at DESC, id DESC);
