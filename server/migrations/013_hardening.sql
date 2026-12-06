-- ---------------------------------------------------------------------------
-- 013 hardening — additive indexes used by the new write-policy and bidding
-- eligibility queries (audit plan phases P3/P4). No data is changed.
--
-- Rollback: DROP INDEX idx_do_lot_buyer ON delivery_orders;
--           DROP INDEX idx_bids_lot_bidder ON bids;
-- ---------------------------------------------------------------------------
CREATE INDEX idx_do_lot_buyer ON delivery_orders (lot_id, buyer_id);
CREATE INDEX idx_bids_lot_bidder ON bids (lot_id, bidder_id);
