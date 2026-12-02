CREATE TABLE "PrintRequest" (
  id UUID PRIMARY KEY,
  description VARCHAR(200) NOT NULL,
  quantity INTEGER NOT NULL,
  status VARCHAR(9) NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL,
  CONSTRAINT ck_description
    CHECK (length(trim(description)) BETWEEN 1 AND 200),
  CONSTRAINT ck_quantity
    CHECK (quantity BETWEEN 1 AND 2147483647),
  CONSTRAINT ck_status CHECK (status IN ('Pending', 'Completed'))
);
