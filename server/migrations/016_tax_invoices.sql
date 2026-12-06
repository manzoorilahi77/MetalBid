-- ---------------------------------------------------------------------------
-- 016 — Server-authoritative tax and invoice numbering (FB-017, FB-053).
--
-- Before: the browser built the invoice number from its own row count and sent
-- whatever tax amounts it liked; two sessions collided on `uq_invoices_number`
-- and the loser got a raw database error.
--
-- After: numbers come from `invoice_sequences` (one counter per series and
-- financial year, bumped in the same transaction as the invoice so the series
-- has no gaps), tax comes from `tax_rules` when a rule matches and from the flat
-- financeConfig rates otherwise, and only one live invoice may exist per
-- delivery order and kind.
--
-- `tax_rules` starts EMPTY on purpose. The rates, HSN codes and effective dates
-- are decision D3: a Chartered Accountant supplies them, nobody guesses them
-- here. With no rules the system keeps today's flat-rate behaviour.
-- ---------------------------------------------------------------------------

CREATE TABLE invoice_sequences (
  series   VARCHAR(8)  NOT NULL,           -- 'INV' | 'RCP'
  fy       CHAR(2)     NOT NULL,           -- start year of the Indian financial year, '26' = Apr 2026 - Mar 2027
  last_no  INT         NOT NULL,
  PRIMARY KEY (series, fy)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE tax_rules (
  id             VARCHAR(64)  NOT NULL PRIMARY KEY,
  category       VARCHAR(48)  NULL,        -- lot category, NULL means any
  hsn            VARCHAR(12)  NULL,        -- recorded on the invoice when set
  gst_rate       DECIMAL(5,2) NOT NULL,
  tcs_rate       DECIMAL(5,2) NOT NULL DEFAULT 0,
  reverse_charge TINYINT(1)   NOT NULL DEFAULT 0,
  effective_from DATE         NOT NULL,
  effective_to   DATE         NULL,
  note           VARCHAR(255) NULL,
  created_by     VARCHAR(64)  NOT NULL,
  created_at     DATETIME(3)  NOT NULL,
  KEY idx_tax_rules_lookup (category, effective_from)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Retire any existing duplicate live invoices (same order and kind), keeping the
-- earliest, so the unique key below can be created. The retired rows stay on the
-- record, marked superseded, with a note saying why.
UPDATE invoices a
  JOIN invoices b ON a.do_id = b.do_id AND a.kind = b.kind AND a.status = 'issued' AND b.status = 'issued'
   AND (b.issued_at < a.issued_at OR (b.issued_at = a.issued_at AND b.id < a.id))
   SET a.status = 'superseded', a.note = CONCAT(COALESCE(a.note, ''), ' [retired by migration 016: duplicate]');

ALTER TABLE invoices
  ADD COLUMN cgst         DECIMAL(16,2) NOT NULL DEFAULT 0 AFTER gst,
  ADD COLUMN sgst         DECIMAL(16,2) NOT NULL DEFAULT 0 AFTER cgst,
  ADD COLUMN igst         DECIMAL(16,2) NOT NULL DEFAULT 0 AFTER sgst,
  ADD COLUMN tax_basis    VARCHAR(16)   NULL,
  ADD COLUMN hsn          VARCHAR(12)   NULL,
  ADD COLUMN reverse_charge TINYINT(1)  NOT NULL DEFAULT 0,
  ADD COLUMN active_key   VARCHAR(160)  GENERATED ALWAYS AS
    (IF(status = 'issued' AND do_id IS NOT NULL, CONCAT(do_id, '|', kind), NULL)) STORED,
  ADD UNIQUE KEY uq_invoices_active (active_key);

-- Carry on from the numbers already issued, so the first server-issued number
-- cannot collide with an invoice that exists. Numbers look like FB/INV/26/1659.
INSERT INTO invoice_sequences (series, fy, last_no)
SELECT SUBSTRING_INDEX(SUBSTRING_INDEX(number, '/', 2), '/', -1),
       SUBSTRING_INDEX(SUBSTRING_INDEX(number, '/', 3), '/', -1),
       MAX(CAST(SUBSTRING_INDEX(number, '/', -1) AS UNSIGNED))
  FROM invoices
 WHERE number REGEXP '^FB/(INV|RCP)/[0-9]{2}/[0-9]+$'
 GROUP BY 1, 2
ON DUPLICATE KEY UPDATE last_no = GREATEST(last_no, VALUES(last_no));
