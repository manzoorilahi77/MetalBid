# Audit records

Nothing in this folder was deleted when the repository was reorganised; the file names are referenced from commit messages and reports, so they are unchanged.

## Recommended reading order

1. `15 — Demo Readiness Report.md` — what works, what was verified, the demonstration sequence, known limits.
2. `16 — Code Review Readiness.md` — the structure/security cleanup that preceded technical review, with what was and was not done.
3. `01 — Executive Summary.md` → `04 — Complete Defect Report.md` — the original audit findings (FB-001…).
4. `11 — Client Decisions D1-D10.md`, `13 — Decision Register and Production Activation.md` — decisions taken and what must be switched on for production.
5. `07 — Security and Production Readiness.md` — the first security assessment (superseded in part by 16).

## Index

| File | Content |
|---|---|
| 01–06 | Executive summary, application inventory, test cases and results, defect report, missing features, cross-role workflow audit |
| 07 | Security and production readiness |
| 08–09 | AI implementation plan, client demonstration plan |
| 10, 12, 14 | Audit progress, implementation progress, stage plan and tracker (chronological work logs) |
| 11, 13 | Client decisions and the decision register |
| 15, 16 | Demo readiness report; code-review readiness report |
| `appendices/` | Backend and frontend source audits, India/Karnataka compliance research, second-pass verification, defects FB-020…FB-067 |
| `testing/` | Playwright/Node scripts used for the audit (intrusive ones are local-only; see its README), raw results and screenshots |
| `findings-raw.md` | Unedited notes the numbered reports were built from |
