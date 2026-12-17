-- Barcode lookups, shared by everyone on this server: the answer from Open Food Facts, so a product is asked about once
-- and the phone never depends on a third party. `status` is 'found' or 'missing' (not in the database, or no calories).
CREATE TABLE barcodes (
  code TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  data TEXT NOT NULL,
  fetched_at INTEGER NOT NULL
) WITHOUT ROWID;
