-- Up Migration
CREATE TABLE echo_project_file (
  owner_id text NOT NULL,
  project_id uuid NOT NULL,
  id uuid NOT NULL,
  object_key text NOT NULL UNIQUE,
  name text NOT NULL,
  byte_length integer NOT NULL CHECK (byte_length BETWEEN 1 AND 2097152),
  content_digest text NOT NULL,
  ready boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (owner_id, project_id, id),
  FOREIGN KEY (owner_id, project_id) REFERENCES echo_project (owner_id, id) ON DELETE CASCADE
);

CREATE TABLE echo_object_cleanup (
  object_key text PRIMARY KEY,
  queued_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE FUNCTION echo_queue_object_cleanup() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO echo_object_cleanup (object_key) VALUES (OLD.object_key) ON CONFLICT DO NOTHING;
  RETURN OLD;
END;
$$;

CREATE TRIGGER echo_project_file_cleanup AFTER DELETE ON echo_project_file
  FOR EACH ROW EXECUTE FUNCTION echo_queue_object_cleanup();
