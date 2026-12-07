# Foreign-key proposal (not applied)

Status: **proposal only.** No migration file was added to `server/migrations/`, and nothing in this document has been run against any shared or production database. It was prepared by reading the schema of a disposable local database and rehearsed only on disposable local databases (see "Rehearsal result").

## Why

The core graph (users, catalogues, lots, bids, wallets, EMD holds, delivery orders and most buyer tables, 42 constraints) is protected by foreign keys. Six newer tables carry the same kind of ids without a constraint, so the database cannot stop a row pointing at a user, lot or order that does not exist:

| Table | Columns that should reference another row | Left without a constraint on purpose |
|---|---|---|
| `invoices` | `party_id`→users, `catalogue_id`→catalogues, `lot_id`→lots, `do_id`→delivery_orders, `issued_by`→users, `supersedes_id`→invoices | — |
| `emd_forfeitures` | `buyer_id`, `raised_by`, `decided_by`→users; `lot_id`→lots; `catalogue_id`→catalogues | — |
| `refund_requests` | `user_id`, `raised_by`, `decided_by`, `processed_by`→users; `lot_id`→lots; `catalogue_id`→catalogues; `dispute_id`→disputes | — |
| `ceo_approvals` | `requested_by`, `decided_by`→users | `ref_id` points at a catalogue, refund, withdrawal or forfeiture depending on `kind`; a database constraint cannot express that |
| `inspection_reports` | `lot_id`→lots, `inspector_id`→users | — |
| `uploads` | `owner_id`, `uploaded_by`→users | `entity_id` is paired with `entity_type`, the same polymorphic case |

`24` constraints in total. All are `RESTRICT` (the default): these are financial and audit records, so deleting a user or lot that they still reference should fail loudly rather than cascade or null out. This matches the application, which never deletes users and only deletes bare draft lots and catalogues.

## Before applying anywhere

1. Take a backup and rehearse on a **copy** first.
2. Run the orphan check below on that copy. Every row must be `0`. A non-zero row means real data already points at nothing; decide per case (repair the reference, or archive the row), do not add the constraint with checks disabled.
3. Confirm both sides of each constraint have the same charset and collation. The local schema uses `utf8mb4_0900_ai_ci`; the shared development database was noted earlier as `utf8mb3`, and MySQL refuses a foreign key between columns with different character sets. Check with:
   ```sql
   SELECT table_name, column_name, character_set_name, collation_name
     FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND (table_name, column_name) IN
          (('users','id'),('lots','id'),('catalogues','id'),('delivery_orders','id'),('disputes','id'),('invoices','party_id'),('uploads','owner_id'));
   ```
4. Confirm the tables are InnoDB and the referenced `id` columns are the primary key (they are locally).
5. Adding a constraint takes a metadata lock and builds an index if one is missing; do it in a quiet window.

## Orphan check (read-only)

```sql
SELECT 'invoices.party_id' AS fk, COUNT(*) AS orphans
  FROM invoices x LEFT JOIN users p ON p.id = x.party_id
 WHERE x.party_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'invoices.catalogue_id' AS fk, COUNT(*) AS orphans
  FROM invoices x LEFT JOIN catalogues p ON p.id = x.catalogue_id
 WHERE x.catalogue_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'invoices.lot_id' AS fk, COUNT(*) AS orphans
  FROM invoices x LEFT JOIN lots p ON p.id = x.lot_id
 WHERE x.lot_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'invoices.do_id' AS fk, COUNT(*) AS orphans
  FROM invoices x LEFT JOIN delivery_orders p ON p.id = x.do_id
 WHERE x.do_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'invoices.issued_by' AS fk, COUNT(*) AS orphans
  FROM invoices x LEFT JOIN users p ON p.id = x.issued_by
 WHERE x.issued_by IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'invoices.supersedes_id' AS fk, COUNT(*) AS orphans
  FROM invoices x LEFT JOIN invoices p ON p.id = x.supersedes_id
 WHERE x.supersedes_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'emd_forfeitures.buyer_id' AS fk, COUNT(*) AS orphans
  FROM emd_forfeitures x LEFT JOIN users p ON p.id = x.buyer_id
 WHERE x.buyer_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'emd_forfeitures.lot_id' AS fk, COUNT(*) AS orphans
  FROM emd_forfeitures x LEFT JOIN lots p ON p.id = x.lot_id
 WHERE x.lot_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'emd_forfeitures.catalogue_id' AS fk, COUNT(*) AS orphans
  FROM emd_forfeitures x LEFT JOIN catalogues p ON p.id = x.catalogue_id
 WHERE x.catalogue_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'emd_forfeitures.raised_by' AS fk, COUNT(*) AS orphans
  FROM emd_forfeitures x LEFT JOIN users p ON p.id = x.raised_by
 WHERE x.raised_by IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'emd_forfeitures.decided_by' AS fk, COUNT(*) AS orphans
  FROM emd_forfeitures x LEFT JOIN users p ON p.id = x.decided_by
 WHERE x.decided_by IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'refund_requests.user_id' AS fk, COUNT(*) AS orphans
  FROM refund_requests x LEFT JOIN users p ON p.id = x.user_id
 WHERE x.user_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'refund_requests.raised_by' AS fk, COUNT(*) AS orphans
  FROM refund_requests x LEFT JOIN users p ON p.id = x.raised_by
 WHERE x.raised_by IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'refund_requests.decided_by' AS fk, COUNT(*) AS orphans
  FROM refund_requests x LEFT JOIN users p ON p.id = x.decided_by
 WHERE x.decided_by IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'refund_requests.processed_by' AS fk, COUNT(*) AS orphans
  FROM refund_requests x LEFT JOIN users p ON p.id = x.processed_by
 WHERE x.processed_by IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'refund_requests.lot_id' AS fk, COUNT(*) AS orphans
  FROM refund_requests x LEFT JOIN lots p ON p.id = x.lot_id
 WHERE x.lot_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'refund_requests.catalogue_id' AS fk, COUNT(*) AS orphans
  FROM refund_requests x LEFT JOIN catalogues p ON p.id = x.catalogue_id
 WHERE x.catalogue_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'refund_requests.dispute_id' AS fk, COUNT(*) AS orphans
  FROM refund_requests x LEFT JOIN disputes p ON p.id = x.dispute_id
 WHERE x.dispute_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'ceo_approvals.requested_by' AS fk, COUNT(*) AS orphans
  FROM ceo_approvals x LEFT JOIN users p ON p.id = x.requested_by
 WHERE x.requested_by IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'ceo_approvals.decided_by' AS fk, COUNT(*) AS orphans
  FROM ceo_approvals x LEFT JOIN users p ON p.id = x.decided_by
 WHERE x.decided_by IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'inspection_reports.lot_id' AS fk, COUNT(*) AS orphans
  FROM inspection_reports x LEFT JOIN lots p ON p.id = x.lot_id
 WHERE x.lot_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'inspection_reports.inspector_id' AS fk, COUNT(*) AS orphans
  FROM inspection_reports x LEFT JOIN users p ON p.id = x.inspector_id
 WHERE x.inspector_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'uploads.owner_id' AS fk, COUNT(*) AS orphans
  FROM uploads x LEFT JOIN users p ON p.id = x.owner_id
 WHERE x.owner_id IS NOT NULL AND p.id IS NULL
UNION ALL
SELECT 'uploads.uploaded_by' AS fk, COUNT(*) AS orphans
  FROM uploads x LEFT JOIN users p ON p.id = x.uploaded_by
 WHERE x.uploaded_by IS NOT NULL AND p.id IS NULL;
```

Expected on a healthy copy: every `orphans` value is `0`.

## Proposed migration (`021_foreign_keys.sql`, to be reviewed, not created)

Several columns have no index of their own, so MySQL will create one per constraint. That is acceptable at this table size; if a table is large, add the indexes first in a separate step.

```sql
ALTER TABLE invoices
  ADD CONSTRAINT fk_invoices_party_id FOREIGN KEY (party_id) REFERENCES users (id),
  ADD CONSTRAINT fk_invoices_catalogue_id FOREIGN KEY (catalogue_id) REFERENCES catalogues (id),
  ADD CONSTRAINT fk_invoices_lot_id FOREIGN KEY (lot_id) REFERENCES lots (id),
  ADD CONSTRAINT fk_invoices_do_id FOREIGN KEY (do_id) REFERENCES delivery_orders (id),
  ADD CONSTRAINT fk_invoices_issued_by FOREIGN KEY (issued_by) REFERENCES users (id),
  ADD CONSTRAINT fk_invoices_supersedes_id FOREIGN KEY (supersedes_id) REFERENCES invoices (id);
ALTER TABLE emd_forfeitures
  ADD CONSTRAINT fk_emd_forfeitures_buyer_id FOREIGN KEY (buyer_id) REFERENCES users (id),
  ADD CONSTRAINT fk_emd_forfeitures_lot_id FOREIGN KEY (lot_id) REFERENCES lots (id),
  ADD CONSTRAINT fk_emd_forfeitures_catalogue_id FOREIGN KEY (catalogue_id) REFERENCES catalogues (id),
  ADD CONSTRAINT fk_emd_forfeitures_raised_by FOREIGN KEY (raised_by) REFERENCES users (id),
  ADD CONSTRAINT fk_emd_forfeitures_decided_by FOREIGN KEY (decided_by) REFERENCES users (id);
ALTER TABLE refund_requests
  ADD CONSTRAINT fk_refund_requests_user_id FOREIGN KEY (user_id) REFERENCES users (id),
  ADD CONSTRAINT fk_refund_requests_raised_by FOREIGN KEY (raised_by) REFERENCES users (id),
  ADD CONSTRAINT fk_refund_requests_decided_by FOREIGN KEY (decided_by) REFERENCES users (id),
  ADD CONSTRAINT fk_refund_requests_processed_by FOREIGN KEY (processed_by) REFERENCES users (id),
  ADD CONSTRAINT fk_refund_requests_lot_id FOREIGN KEY (lot_id) REFERENCES lots (id),
  ADD CONSTRAINT fk_refund_requests_catalogue_id FOREIGN KEY (catalogue_id) REFERENCES catalogues (id),
  ADD CONSTRAINT fk_refund_requests_dispute_id FOREIGN KEY (dispute_id) REFERENCES disputes (id);
ALTER TABLE ceo_approvals
  ADD CONSTRAINT fk_ceo_approvals_requested_by FOREIGN KEY (requested_by) REFERENCES users (id),
  ADD CONSTRAINT fk_ceo_approvals_decided_by FOREIGN KEY (decided_by) REFERENCES users (id);
ALTER TABLE inspection_reports
  ADD CONSTRAINT fk_inspection_reports_lot_id FOREIGN KEY (lot_id) REFERENCES lots (id),
  ADD CONSTRAINT fk_inspection_reports_inspector_id FOREIGN KEY (inspector_id) REFERENCES users (id);
ALTER TABLE uploads
  ADD CONSTRAINT fk_uploads_owner_id FOREIGN KEY (owner_id) REFERENCES users (id),
  ADD CONSTRAINT fk_uploads_uploaded_by FOREIGN KEY (uploaded_by) REFERENCES users (id);
```

## Rehearsal result (disposable local databases only)

The 24 constraints were applied to a local, disposable test database and the full integration suite was run against it: **334 of 337 tests passed.** The three failures are test fixtures that insert invoices pointing at a user or catalogue that does not exist (`D10` retention report, `D10` erasure, `FB-053` sequence migration). They are fixture shortcuts, not application behaviour, and would be fixed by inserting the parent rows first. The orphan check returned 0 on the local test and demonstration databases. The constraints were then removed again from both; the repository still contains no migration for them.

## Application impact

* Inserts that name a missing user, lot or order start failing with a database error. The write path (`persistence/mutate.mjs`) already validates ownership and existence for most of these, and the integration suite (`npm run test:integration`) should be run against the migrated schema before release.
* The demo seed (`scripts/seed-demo.mjs`) inserts parents before children; run it once on the migrated copy to confirm.
* Rollback: `ALTER TABLE ... DROP FOREIGN KEY fk_<table>_<column>;` for each constraint. Dropping them loses no data.
