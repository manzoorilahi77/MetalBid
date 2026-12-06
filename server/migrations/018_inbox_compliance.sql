-- ---------------------------------------------------------------------------
-- 018 — Enquiries, grievances, retention policy, data requests (D9, D10).
--
-- Enquiries and grievances are real records that reach staff. A reference
-- number is handed back to the visitor so they can ask after it later.
--
-- Retention policy is CONFIGURATION ONLY here: the periods are for counsel to
-- decide (D10), so a row starts with no period and status 'unconfirmed', and
-- nothing is ever deleted on an unconfirmed period. Financial and legally
-- significant classes are protected in code regardless of what is configured.
-- ---------------------------------------------------------------------------

CREATE TABLE enquiries (
  id          VARCHAR(64)  NOT NULL PRIMARY KEY,
  reference   VARCHAR(24)  NOT NULL,
  kind        VARCHAR(16)  NOT NULL,
  name        VARCHAR(120) NOT NULL,
  email       VARCHAR(191) NOT NULL,
  phone       VARCHAR(32)  NULL,
  company     VARCHAR(191) NULL,
  interest    VARCHAR(16)  NULL,
  message     TEXT         NOT NULL,
  status      VARCHAR(16)  NOT NULL DEFAULT 'new',
  handled_by  VARCHAR(64)  NULL,
  handled_at  DATETIME(3)  NULL,
  note        TEXT         NULL,
  ip          VARCHAR(64)  NULL,
  created_at  DATETIME(3)  NOT NULL,
  UNIQUE KEY uq_enquiries_ref (reference),
  KEY idx_enquiries_status (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE grievances (
  id          VARCHAR(64)  NOT NULL PRIMARY KEY,
  reference   VARCHAR(24)  NOT NULL,
  name        VARCHAR(120) NOT NULL,
  email       VARCHAR(191) NOT NULL,
  phone       VARCHAR(32)  NULL,
  category    VARCHAR(16)  NOT NULL,
  subject     VARCHAR(191) NOT NULL,
  message     TEXT         NOT NULL,
  related_ref VARCHAR(64)  NULL,
  status      VARCHAR(16)  NOT NULL DEFAULT 'open',
  assigned_to VARCHAR(64)  NULL,
  resolved_at DATETIME(3)  NULL,
  ip          VARCHAR(64)  NULL,
  created_at  DATETIME(3)  NOT NULL,
  UNIQUE KEY uq_grievances_ref (reference),
  KEY idx_grievances_status (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE grievance_updates (
  id           VARCHAR(64) NOT NULL PRIMARY KEY,
  grievance_id VARCHAR(64) NOT NULL,
  at           DATETIME(3) NOT NULL,
  author_id    VARCHAR(64) NULL,
  text         TEXT        NOT NULL,
  is_public    TINYINT(1)  NOT NULL DEFAULT 1,
  KEY idx_grievance_updates (grievance_id, at),
  CONSTRAINT fk_grievance_updates FOREIGN KEY (grievance_id) REFERENCES grievances (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE retention_policies (
  data_class     VARCHAR(32)  NOT NULL PRIMARY KEY,
  retention_days INT          NULL,
  action         VARCHAR(16)  NOT NULL DEFAULT 'retain',
  status         VARCHAR(16)  NOT NULL DEFAULT 'unconfirmed',
  note           VARCHAR(500) NULL,
  updated_by     VARCHAR(64)  NULL,
  updated_at     DATETIME(3)  NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE data_requests (
  id          VARCHAR(64)  NOT NULL PRIMARY KEY,
  user_id     VARCHAR(64)  NOT NULL,
  kind        VARCHAR(16)  NOT NULL,
  status      VARCHAR(16)  NOT NULL DEFAULT 'open',
  reason      VARCHAR(500) NULL,
  outcome     TEXT         NULL,
  decided_by  VARCHAR(64)  NULL,
  decided_at  DATETIME(3)  NULL,
  created_at  DATETIME(3)  NOT NULL,
  KEY idx_data_requests (status, created_at),
  KEY idx_data_requests_user (user_id),
  CONSTRAINT fk_data_requests_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
