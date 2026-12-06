# 13 — Decision Register and Production Activation

Maintained on branch `shafwan_prototype6`. The owner approved the technical implementation of decisions D1 to D10 on 2026-12-06 (see doc 11 for the reasoning). Approval covers building the mechanisms and running them with **demonstration configurations**. It does not activate anything in production. This register has five parts:

1. Approved demonstration configurations
2. Configurable business policies (where each lives)
3. Production activation requirements
4. Client decisions still needed before launch
5. Chartered Accountant and legal confirmations

Status words: **built** (implemented and tested), **in progress**, **planned**.

## 1. Approved demonstration configurations

These are the values the application ships with. They are defaults in code or in the settings tables, not facts about the client's business. Each is changeable by an authorised administrator through the settings screens or API, with validation and an audit record.

| Area | Setting | Demonstration value | Status |
|---|---|---|---|
| D1 | Minimum step | Per lot increment (existing) | built |
| D1 | Maximum jump per bid | Off unless set on the lot or catalogue; confirmation prompt for large jumps | in progress |
| D2 | EMD percentage | 5% of lot value | built (config) |
| D2 | Minimum / maximum EMD | ₹10,000 / ₹5,00,000 | built (config) |
| D2 | Loser release target | 24 hours | built (config) |
| D2 | Winner payment deadline | 7 days | built (config) |
| D2 | CEO approval for forfeiture | From ₹1,50,000 | built (config) |
| D3 | GST / TCS when no rule matches | 18% / 1% flat, labelled `flat_default` on the invoice | built |
| D3 | Tax rules table | Empty. The CA's rates are entered as data with effective dates | built (API); admin screen in progress |
| D4 | Platform commission | 10% of the amount above reserve | built (config) |
| D4 | Buyer premium | 1% | built (config) |
| D5 | Leader re-bid | Blocked for manual bids; server-side auto-bid with a confidential maximum | planned |
| D6 | Notice before bidding starts | 24 hours; shorter only where no EMD is required | planned |
| D7 | OTP | Six digits, 10 minutes, five attempts, e-mail; console driver in development, memory driver in tests | built |
| D7 | KYC requirement before bidding | KYC verified, plus EMD where the lot needs it | built |
| D8 | One-click role login | Only in a build with `VITE_DEMO=1`; `npm run check:bundle` guards production | built |
| D10 | Retention periods | None invented; periods are entered as configuration and nothing auto-deletes | planned |
| D10 | Grievance officer and contacts | Empty fields the client fills in; nothing invented | planned |

## 2. Configurable business policies

| Policy | Where it is configured | Validation and audit |
|---|---|---|
| Finance rates, EMD, windows, thresholds | `financeConfig` setting (`/api/settings/financeConfig`) | Schema validation; before and after audit row |
| Withdrawal window, CEO delegation | `withdrawalWindow`, `ceoDelegation` settings | Same |
| Tax rules (rate, TCS, HSN, reverse charge, dates) | `tax_rules` table (`/api/tax-rules`) | Rules are ended, not edited; audit rows |
| Invoice number series | `invoice_sequences`, per series and financial year | Gapless; unique |
| Delivery provider for codes | `OTP_DRIVER` environment value | `none` in production until a provider exists |
| Password rule | `server/src/auth/password.mjs` (12 characters minimum) | Server enforced, mirrored in `src/lib/validators.ts` |
| Sign-in throttle | `throttle` in `server/src/api/auth.mjs` | Tested with production numbers |

## 3. Production activation requirements

Nothing below is switched on by this branch. Each item needs the stated step first.

- **Real customer money** (EMD custody, wallet top-ups, release, forfeiture): the client and legal counsel approve the structure. Until then all EMD and wallet movements are simulated ledger entries.
- **Tax on real invoices**: a CA fills the tax rules table and confirms the open points in part 5. Until then invoices say `flat_default`.
- **Registration**: a real e-mail provider is configured. Without one the production server refuses registration (503) instead of pretending to send a code.
- **SMS**: DLT registration and an SMS provider. Not purchased.
- **Paid GSTIN, PAN or bank verification APIs**: not purchased. The application checks format and check digits only and does not describe that as government verification.
- **Demo build**: deploy a build without `VITE_DEMO=1`; run `npm run check:bundle` on the result.
- **Passwords on the live demo site**: not touched by this branch. Rotating them is a separate, owner-approved step.
- **Database**: migrations 013 to 016 are applied to local databases only. Applying them to the shared database is a separate step; migration 016 retires duplicate live invoices (same order and kind) and seeds the invoice sequence from existing numbers.

## 4. Client decisions still needed before launch

- Final EMD, commission and premium values (the numbers above are demonstration values).
- Whether any buyers are exempt from EMD, and on what terms.
- Which e-mail and SMS providers, and which sender names.
- Which business types may register and what documents each must supply (the mechanism is configurable; the list is theirs).
- Public contact details and the grievance officer's name and contact.
- Wording of the public claims that remain (only substantiated claims are shown).

## 5. CA and legal confirmations

Chartered Accountant:
- GST rate and HSN for each category sold (ferrous scrap, non-ferrous, coal, fly ash, chemicals, oils).
- Whether TCS applies, its rate, and its base (taxable value or GST-inclusive; the code uses taxable value today).
- Reverse-charge cases (unregistered sellers).
- GST on the platform's commission (receipts carry none today).
- E-invoicing and e-way bill thresholds.
- Invoice number format (the code keeps numbers within 16 characters).

Legal counsel:
- Whether holding bidders' EMD is a regulated activity, and the forfeiture clause.
- Terms of use, privacy notice, auction rules and the grievance mechanism text.
- Retention periods per data class under the DPDP Act and tax law.
- Consent wording and the data export and erasure process.
