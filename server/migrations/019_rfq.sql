-- ---------------------------------------------------------------------------
-- 019 — Buyer requirements (RFQ).
--
-- A verified buyer posts what they want to buy; verified sellers answer with a
-- quote; the buyer accepts one. Quotes are confidential between each seller and
-- the buyer (other sellers never see them). After an award the two parties see
-- each other's firm so the trade can proceed directly; the platform records it.
-- ---------------------------------------------------------------------------

CREATE TABLE rfqs (
  id               VARCHAR(64)   NOT NULL PRIMARY KEY,
  reference        VARCHAR(24)   NOT NULL,
  buyer_id         VARCHAR(64)   NOT NULL,
  title            VARCHAR(191)  NOT NULL,
  metal            VARCHAR(64)   NOT NULL,
  category         VARCHAR(48)   NULL,
  grade            VARCHAR(96)   NULL,
  quantity         DECIMAL(14,3) NOT NULL,
  uom              VARCHAR(8)    NOT NULL,
  delivery_location VARCHAR(191) NOT NULL,
  required_by      DATE          NULL,
  target_rate      DECIMAL(14,2) NULL,
  notes            TEXT          NULL,
  status           VARCHAR(16)   NOT NULL DEFAULT 'open',
  quote_deadline   DATETIME(3)   NOT NULL,
  awarded_quote_id VARCHAR(64)   NULL,
  close_reason     VARCHAR(500)  NULL,
  created_at       DATETIME(3)   NOT NULL,
  closed_at        DATETIME(3)   NULL,
  UNIQUE KEY uq_rfqs_ref (reference),
  KEY idx_rfqs_status (status, quote_deadline),
  KEY idx_rfqs_buyer (buyer_id, created_at),
  CONSTRAINT fk_rfqs_buyer FOREIGN KEY (buyer_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE rfq_quotes (
  id             VARCHAR(64)   NOT NULL PRIMARY KEY,
  rfq_id         VARCHAR(64)   NOT NULL,
  seller_id      VARCHAR(64)   NOT NULL,
  rate           DECIMAL(14,2) NOT NULL,
  available_qty  DECIMAL(14,3) NOT NULL,
  lead_time_days INT           NULL,
  note           VARCHAR(1000) NULL,
  status         VARCHAR(16)   NOT NULL DEFAULT 'submitted',
  created_at     DATETIME(3)   NOT NULL,
  updated_at     DATETIME(3)   NOT NULL,
  UNIQUE KEY uq_quote_per_seller (rfq_id, seller_id),
  KEY idx_quotes_seller (seller_id, created_at),
  CONSTRAINT fk_quotes_rfq FOREIGN KEY (rfq_id) REFERENCES rfqs (id) ON DELETE CASCADE,
  CONSTRAINT fk_quotes_seller FOREIGN KEY (seller_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
