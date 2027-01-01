-- Up Migration
ALTER TABLE echo_conversation
  ADD COLUMN root_id uuid,
  ADD COLUMN source_id uuid,
  ADD COLUMN fork_after_id uuid,
  ADD CONSTRAINT echo_branch_root_fk FOREIGN KEY (owner_id, root_id)
    REFERENCES echo_conversation (owner_id, id) ON DELETE CASCADE,
  ADD CONSTRAINT echo_branch_tree_check CHECK (
    (root_id IS NULL AND fork_after_id IS NULL) OR
    (root_id IS NOT NULL AND root_id <> id AND source_id IS NOT NULL AND source_id <> id)
  );

-- Each fork starts from a snapshot of its source, so a promoted copy has no deletion dependency on that source.
CREATE INDEX echo_branch_root_idx ON echo_conversation (owner_id, root_id, created_at, id) WHERE root_id IS NOT NULL;
