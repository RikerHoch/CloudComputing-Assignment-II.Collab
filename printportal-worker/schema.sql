-- Simple lecturer-compatible API stored alongside the old D1 schema safely.
-- Existing PrintRequest/StatusHistory are not dropped or modified.
CREATE TABLE IF NOT EXISTS PrintRequestSimple (
  id TEXT PRIMARY KEY NOT NULL,
  description TEXT NOT NULL CHECK (length(trim(description)) BETWEEN 1 AND 200),
  quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 2147483647),
  status TEXT NOT NULL CHECK (status IN ('Pending', 'Completed')),
  createdAt TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_simple_request_created ON PrintRequestSimple(createdAt);
