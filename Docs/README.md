# Documentation map

| Folder | What it holds | Status |
|---|---|---|
| [`architecture/`](architecture/) | How the system works **today**: overview and folder tree, auction/bidding/money, database, session tokens, foreign-key proposal | current |
| [`audit/`](audit/) | The FB-001…FB-076 audit, client decisions D1–D10, implementation trackers, demo readiness, review readiness, audit test scripts | historical record + current reports (see its README) |
| [`specs/`](specs/) | Approved screen and role specification (read before changing a role) | approved reference |
| `plans/`, `prompt/`, `superpowers/`, `staff-on-behalf-of-buyer-seller-prompt.md` | Early planning notes and prompts for individual features | historical |
| `refactor-decisions/` | Decisions taken during the earlier behaviour-preserving refactor phases | historical |
| `v1.0.0`, `v1.0.1`, `v1.0.2` | Original requirements and work breakdown | historical |

Code-level documentation lives next to the code: `server/README.md` (endpoints, auth, scheduler, deployment), `prototype_v2/ferrobid/README.md` and `ARCHITECTURE.md` (web app).
