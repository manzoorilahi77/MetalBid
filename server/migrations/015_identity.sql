-- ---------------------------------------------------------------------------
-- 015 — Identity: real registration, one-time codes, recovery, terms.
--
-- FB-007  Registration was client-only. A visitor now becomes a `users` row in
--         status 'pending' and only becomes 'active' after proving they control
--         the e-mail address with a one-time code.
-- FB-038  "Forgot password" was a toast. Recovery uses the same one-time-code
--         table, with its own purpose, so there is one place that enforces
--         expiry, attempt limits and single use.
-- FB-009  `pan` is stored beside `gstin` so the pair can be cross-checked.
--
-- The code itself is never stored: only an HMAC of it, keyed with the server
-- secret and bound to the challenge id, so a copy of this table cannot be
-- replayed and two challenges never share a digest.
-- ---------------------------------------------------------------------------

ALTER TABLE users
  ADD COLUMN pan               VARCHAR(10)  NULL AFTER gstin,
  ADD COLUMN email_verified_at DATETIME(3)  NULL,
  ADD COLUMN phone_verified_at DATETIME(3)  NULL;

CREATE INDEX idx_users_phone ON users (phone);
CREATE INDEX idx_users_gstin ON users (gstin);

CREATE TABLE otp_challenges (
  id            VARCHAR(64)  NOT NULL PRIMARY KEY,
  user_id       VARCHAR(64)  NOT NULL,
  purpose       VARCHAR(16)  NOT NULL,           -- 'register' | 'recover'
  channel       VARCHAR(8)   NOT NULL,           -- 'email' (sms after decision D7)
  destination   VARCHAR(191) NOT NULL,
  code_hash     CHAR(64)     NOT NULL,
  attempts      INT          NOT NULL DEFAULT 0,
  max_attempts  INT          NOT NULL DEFAULT 5,
  created_at    DATETIME(3)  NOT NULL,
  expires_at    DATETIME(3)  NOT NULL,
  consumed_at   DATETIME(3)  NULL,
  locked_at     DATETIME(3)  NULL,
  ip            VARCHAR(64)  NULL,
  KEY idx_otp_user_purpose (user_id, purpose, created_at),
  CONSTRAINT fk_otp_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Who accepted which version of the terms, when, from where. Acceptance is a
-- record the platform may need to produce, so it is a row, not a boolean.
CREATE TABLE terms_acceptances (
  id            VARCHAR(64)  NOT NULL PRIMARY KEY,
  user_id       VARCHAR(64)  NOT NULL,
  terms_version VARCHAR(32)  NOT NULL,
  accepted_at   DATETIME(3)  NOT NULL,
  ip            VARCHAR(64)  NULL,
  user_agent    VARCHAR(255) NULL,
  KEY idx_terms_user (user_id, accepted_at),
  CONSTRAINT fk_terms_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
