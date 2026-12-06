-- ---------------------------------------------------------------------------
-- 017 — Bidding policy (decisions D1, D5, D6, D2 per-catalogue EMD).
--
-- D1  An optional maximum jump per bid, and a softer "confirm this bid"
--     threshold, per lot or per catalogue. NULL means "use the next level up":
--     lot, then catalogue, then the platform settings (financeConfig).
-- D5  Auto-bids need a deterministic order when two buyers set the same
--     maximum: `seq` records which row was created first.
-- D6  A catalogue may carry its own minimum notice before bidding starts.
-- D2  A catalogue may declare that no EMD is required for it. The lot's own
--     pre-bid EMD figure is then not demanded at bid time.
-- ---------------------------------------------------------------------------

ALTER TABLE lots
  ADD COLUMN max_jump_pct     DECIMAL(6,2) NULL,
  ADD COLUMN confirm_jump_pct DECIMAL(6,2) NULL;

ALTER TABLE catalogues
  ADD COLUMN max_jump_pct     DECIMAL(6,2) NULL,
  ADD COLUMN confirm_jump_pct DECIMAL(6,2) NULL,
  ADD COLUMN min_notice_hours INT          NULL,
  ADD COLUMN emd_required     TINYINT(1)   NOT NULL DEFAULT 1;

ALTER TABLE auto_bids
  ADD COLUMN seq BIGINT NOT NULL AUTO_INCREMENT, ADD UNIQUE KEY uq_autobid_seq (seq);
