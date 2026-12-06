-- 020 — A buyer's acceptance of a catalogue's terms is a record, not a session flag (FB-041).
ALTER TABLE terms_acceptances
  ADD COLUMN catalogue_id VARCHAR(64) NULL,
  ADD KEY idx_terms_catalogue (user_id, catalogue_id);
