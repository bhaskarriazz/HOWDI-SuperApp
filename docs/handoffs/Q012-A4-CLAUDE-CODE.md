# Q-012-A4 — Claude Code frontend handoff

Branch `claude/q012a-site-studio`. Zen V2 proposals, pending visual review. Nothing merged, deployed, published, bought or charged.

## Screens (source)
| Screen | Atlas / EXT | File | Backend |
|---|---|---|---|
| WEB-007 Theme customiser | WEB-007 | `SiteStudioTheme.jsx` | Studio draft load/save (`theme` = `zen-blue-light` or `zen-blue-dark` only). Other options preview-only, never sent. |
| WBD-002 Theme store (free only) | WBD-002 | `SiteStudioTheme.jsx` | Studio catalogue (`themes`, `premium`). Premium purchase disabled. |
| WBD-001 Website editor (desktop) | WBD-001 | `SiteStudioDesktop.jsx` | Same Studio draft contract as WEB-008. |
| WEB-008 Page editor (refactored) | WEB-008 | `SiteStudio.jsx` + `studioDraftHook.jsx` | Unchanged contract; state logic moved into a shared hook. |
| EXT-0019..0044 | see `SparkExtensions.jsx` | `SparkExtensions.jsx`, `extModel.mjs` | None. Synthetic data labelled. No calls made. |

## Backend contracts still required (for Codex Main)
Nothing in this increment calls these. Screens show synthetic data and say so.
- **Creator (EXT-0019..0028):** creator registration/profile; creator storefront; theme upload + validation report; schema linter results; licence declaration record; free-catalogue entries owned by creators; premium purchase confirmation (sandbox only); royalty/sales dashboard; release notes per version; buyer support tickets.
- **Custom build and freelancers (EXT-0029..0032):** build request record (name 3–80, description 20–500, budget band, optional date ≥ today); quote/bid records (total in paise, delivery days, note); bid selection record; milestones with status; handoff pack records.
- **Domain, publish, login, apps (EXT-0033..0044):** domain ownership-proof record and check; verification step state; SSL status; publish preflight (must not publish); site access roles; custom login template fields (preview only until approved); app build / signing consent record; hosting plan catalogue (no purchase); export job.
- **Hard constraints:** no endpoint may change DNS, buy a domain or hosting, publish a website, or take a payment without separate authorisation.

## Tracker corrections
- WEB-003 / Build Matrix note "backend title limit 80 vs client 100" is resolved at `195138b` (client and studio-model limit = 80).

## Verification
- Unit: `node --test apps/customer/src/v8/zen/site-studio/*.test.mjs` → 35/35.
- Browser (contract double): `run.mjs` 47/47; `run-a4.mjs` 22/22 at 390/768/1280/1440 px.
- Not run: real backend, PostgreSQL 16 (pending authorised environment), visual approval.
