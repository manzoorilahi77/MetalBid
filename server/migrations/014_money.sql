-- ---------------------------------------------------------------------------
-- 014 money — EMD holds and wallet ledger idempotency (audit plan phase P4,
-- defects FB-001, FB-003, FB-035).
--
-- * wallet_ledger.idempotency_key: a retried credit or EMD lock with the same
--   key returns the original result instead of moving money twice.
-- * emd_holds: the source of truth for "this buyer has EMD locked on this lot".
--   selection_lots.emd_funded remains as a mirror for the existing UI, but only
--   server code (fundEmd, the scheduler) may set it. Existing funded rows are
--   backfilled as held so nobody who legitimately funded loses eligibility.
--
-- Rollback: DROP TABLE emd_holds;
--           ALTER TABLE wallet_ledger DROP INDEX uq_ledger_idem, DROP COLUMN idempotency_key;
-- Ledger rows are retained either way.
-- ---------------------------------------------------------------------------
ALTER TABLE wallet_ledger
  ADD COLUMN idempotency_key VARCHAR(96) NULL AFTER note,
  ADD UNIQUE KEY uq_ledger_idem (user_id, idempotency_key);

CREATE TABLE emd_holds (
  id            VARCHAR(64)  NOT NULL,
  buyer_id      VARCHAR(64)  NOT NULL,
  lot_id        VARCHAR(64)  NOT NULL,
  catalogue_id  VARCHAR(64)  NOT NULL,
  amount        DECIMAL(16,2) NOT NULL,
  status        VARCHAR(16)  NOT NULL DEFAULT 'held',
  lock_ledger_id    VARCHAR(64) NULL,
  release_ledger_id VARCHAR(64) NULL,
  note          VARCHAR(255) NULL,
  created_at    DATETIME(3)  NOT NULL,
  released_at   DATETIME(3)  NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_emd_hold_buyer_lot (buyer_id, lot_id),
  KEY idx_emd_hold_lot (lot_id, status),
  KEY idx_emd_hold_catalogue (catalogue_id),
  CONSTRAINT fk_emd_hold_buyer FOREIGN KEY (buyer_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_emd_hold_lot FOREIGN KEY (lot_id) REFERENCES lots (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

INSERT INTO emd_holds (id, buyer_id, lot_id, catalogue_id, amount, status, note, created_at)
SELECT CONCAT('hold-', LEFT(MD5(CONCAT(sl.buyer_id, '|', sl.lot_id)), 12)),
       sl.buyer_id, sl.lot_id, sl.catalogue_id, l.pre_bid_emd, 'held',
       'backfilled from selection_lots at migration 014', UTC_TIMESTAMP(3)
  FROM selection_lots sl
  JOIN lots l ON l.id = sl.lot_id
 WHERE sl.emd_funded = 1;
