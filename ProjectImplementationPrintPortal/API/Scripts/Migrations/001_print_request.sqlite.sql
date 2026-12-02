CREATE TABLE "PrintRequest" (
  id TEXT PRIMARY KEY NOT NULL,
  description TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  status TEXT NOT NULL,
  "createdAt" TEXT NOT NULL,
  CONSTRAINT ck_description
    CHECK (length(trim(description)) BETWEEN 1 AND 200),
  CONSTRAINT ck_quantity
    CHECK (quantity BETWEEN 1 AND 2147483647),
  CONSTRAINT ck_status CHECK (status IN ('Pending', 'Completed'))
);
