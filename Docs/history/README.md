# Historical records

Documents that were correct when they were written but no longer describe the system. They are kept because they explain why the code is shaped the way it is. For how the system works today, read `Docs/architecture/`; for the approved screens and roles, read `Docs/specs/`.

| Folder | What it holds |
|---|---|
| `requirements/v1.0.0`, `v1.0.1`, `v1.0.2` | The original prototype requirements and work breakdown, in the order they were issued |
| `feature-designs/` | Design notes and step-by-step plans for three early features: the buyer pre-auction flow, field-inspection catalogue assignment, and the public marketplace on real data. Each feature has a `-design` and/or a `-plan` file with the same date prefix |
| `prompts/` | Briefs written for AI-assisted implementation of the buyer flow and of staff acting on behalf of buyers and sellers |
| `refactor-decisions/` | Decisions recorded during the behaviour-preserving refactor phases 17, 21, 25 and 28 (see `CLAUDE.md` for the rules those phases followed) |
| `content/guest2-page-copy.md` | Page copy for a second public site ("guest 2": For Buyers, For Sellers, How It Works) that has since been removed; the public site is `src/guest1/` |

Nothing here is read by the build, the tests or the running application.
