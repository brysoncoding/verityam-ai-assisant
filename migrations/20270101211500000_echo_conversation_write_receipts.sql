-- Up Migration
CREATE TABLE echo_conversation_write (
  owner_id text NOT NULL,
  conversation_id uuid NOT NULL,
  write_id uuid NOT NULL,
  base_revision integer NOT NULL,
  payload_digest text NOT NULL,
  PRIMARY KEY (owner_id, conversation_id, write_id),
  FOREIGN KEY (owner_id, conversation_id) REFERENCES echo_conversation (owner_id, id) ON DELETE CASCADE
);
