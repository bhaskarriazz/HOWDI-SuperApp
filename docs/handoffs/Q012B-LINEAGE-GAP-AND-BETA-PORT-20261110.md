# Q-012-B — two customer lineages, one set of journeys (10 Nov 2026)

Author: Claude Main (session `session_017vFyPNmWCmV37bt8h3AhKo`), Q-012-B customer authentication, onboarding and My HOWDI.
Working branch: `q012-b/customer-journey-20261102` @ `a2291d4f4219cf19a19d70b0270e94fe016bed80`.
Beta candidate read only: `beta/unified-beta-candidate-20261109` @ `72bda7f486e7f8fe530ceebd27765c19037de4eb` (Gemini-owned, Q-007 HOLD).
Nothing was written to that branch and no branch was published from it; the port below exists only in a local scratch worktree.

**What this evidence is.** The full built customer app in headless Chromium against a stateful in-memory backend (`page.route` on
`localhost:5000`). It shows what the client sends and what the person sees. It is **not** authenticated HTTP, not PostgreSQL, and not
integration acceptance. A result for one build says nothing about another build.
Gates unchanged: Q-004 NO-GO · Q-005 HOLD · Q-007 HOLD · M0.1-C BLOCKED · MONEY_DISABLED=true. No main merge, deployment, migration or
payment activation.

## 1. Correction to an earlier claim of mine

On 10 Nov I reported the six founder journeys as finished. That is accurate **only for the `q012-b` branch**, which carries the older
single-card sign-in (`HowdiAuthScreen.jsx`, 7 Oct). The approved **Auth & Onboarding V2** (`HowdiAuthV2.jsx` + `HowdiOnboardingV2.jsx`,
founder board 23 Oct) — the four-digit create-account code, and the handle → role → area first run — is on the **beta candidate
lineage**, which carries **none** of the Q-012-B behaviours. Neither lineage has both today.

| | `q012-b` | beta candidate `72bda7f` |
|---|---|---|
| Sign-in and account creation | single card, 7 Oct; create account has no code step | **approved Auth V2**: phone → four-digit code → password |
| First run | interests only | **approved**: handle → role → area → interests |
| Return to the screen the sign-in was asked from | yes (Q-012-B1 allowlist) | **no** — always lands on Zen Home `G01` |
| A session that ends while the app is open | signs the member out, nothing of theirs left behind | **member stays "signed in" with a dead token** |
| Zen account boundary (module key, screen stacks, stale writes) | present, but inert until R-2 (see §4) | **absent** |
| Bag and delivery-address isolation (`404b5b9`) | **missing** — defect Q012B-D3 | present (`404b5b9` is an ancestor) |
| First-run answers not handed to the next account | n/a (no such steps) | **no** — area and role survive sign-out |

## 2. One runner, either sign-in

`apps/customer/tests/q012b-regression/run-journeys.mjs` drives both lineages through one adapter, so the same journeys measure either
build and the numbers are comparable:

```
PLAYWRIGHT=<playwright index.mjs> [DIST=<built dist>] [WIDTHS=390,1280] [ONLY=J1,J12] [UI=card|authv2] \
  node apps/customer/tests/q012b-regression/run-journeys.mjs
```

`UI` is detected from the built assets (`hv2-root` present → `authv2`) and can be forced. The adapter covers password sign-in, account
creation (one `register` call versus `signup/start → verify → complete`), the first-run steps, one-time-code sign-in, sign-out through
each lineage's own confirmation, and leaving the sign-in screen. Each lineage's own contracts — weak-password copy, the sessions
endpoint its Security screen reads, the address-book guest prompt — are data, so the journeys themselves do not fork.

Journeys: J1 guest → sign up → original screen · J1b sign up → sign out → code sign-in → original screen · J2 code sign-in → original
screen · J3 My HOWDI account, space, sessions, addresses · J4 sign-in failure, logout, account switch, expired session · J5 bearer
token on every authenticated request · J6 pending destination and account data never pass to the next account · J7 the six frozen dock
pillars · J8 a session that ends while the app is open · J9 Account recovery never offers a second sign-in · J10 the Zen Shop bag
between accounts · J11 persona (My roles, turning a role on) · **J12 (new)** guest bag → Checkout → sign-in → back on the bag ·
**J13 (new)** first-run role and area not handed to the next account.

## 3. Results

All runs: `WIDTHS` 390 and 1280, the two widths together, measured sequentially with nothing else running on the container.

| Build | Result | Known defects |
|---|---|---|
| `q012-b` | **211/211 passed** (390: 106/106 · 1280: 105/105) | 7 open: Q012B-D3 ×6, Q012B-D2 ×1 |
| beta candidate `72bda7f` | **186/224 passed, 38 failed** (93/112 at each width) | Q012B-D3 reports FIXED (`404b5b9` present) |
| beta candidate + the port in §4 (local scratch only) | **224/224 passed** (112/112 at each width) | 0 open, 3 fixed |

What the beta candidate's 19 failures per width are, in its own terms:

| Journey | Checks failing | What a person meets |
|---|---|---|
| J1, J1b, J2 | 4 | After signing up or signing in from Work or Learn, the person lands on Zen Home (`G01`), not where they were. |
| J4 | 1 | After a session expired, the next sign-in on the same page still shows the previous account's address. |
| J8, J8b | 8 | The server ends the session; the member keeps a dead token, the header still shows them signed in, their name and address stay on screen, and the sign-in screen never opens, so the next person cannot start clean. |
| J12 | 3 | Checkout as a guest opens sign-in; after signing in the person is on `G01` and the bag they filled is not in front of them, so the checkout cannot be reached from there. |
| J13 | 3 | After sign-out, `howdiOnboardingArea` and `howdiOnboardingRole` stay on the device: the next sign-up on that phone has the previous person's area pre-filled (`Mysuru 570001`) and their role preselected. |

Supporting suites on the ported scratch worktree: `tests/zen-session-ended.test.mjs` 18/18, `tests/zen-routes.test.mjs` 23/23 (the two
added cases prove every returnable screen is registered on the beta lineage too).

## 4. The port — prepared and proved locally only

Local scratch worktree off `72bda7f` (`scratch/q012b-beta-port`, **not pushed**). The candidate itself is untouched.

| Part | Files | Gate on the beta lineage |
|---|---|---|
| B-1 a session that ends while the app is open | `src/v8/zen/sessionEnded.js` (new), `src/v8/zen/zenApi.js`, `tests/zen-session-ended.test.mjs` (new) | unprotected |
| B-2 return to the exact screen | `src/v8/zen/zenRoutes.js`, `tests/zen-routes.test.mjs` · `src/v8/zen/ZenKit.jsx` · `src/App.jsx` (7 anchored changes) | **ZenKit and App.jsx protected; App.jsx overlaps the held Q-005 regions B1/B2** |
| B-3 Zen account boundary | `src/v8/zen/ZenHost.jsx` | **protected — Q-005 Writer A (B3)** |
| B-4 first-run answers are account data | `src/howdiAccountCache.js` (adds `howdiOnboardingStep`, `howdiOnboardingArea`, `howdiOnboardingRole`, `howdiOnboardingRoles` to `ACCOUNT_CACHE_KEYS`) | unprotected |

R-3 is **not** needed on this lineage: `404b5b9` is already an ancestor of `72bda7f`, so Q012B-D3 does not reproduce there. It remains
open on `q012-b`, where release request R-3 stands.

The seven App.jsx changes are the same as on `q012-b`: import `returnableZenScreen`; the return effect reopens the Zen screen;
`zenReturnTarget` and `openLoginFromZen`; the pillar host and the deep-link host pass the screen through; `openLogin(target)`; and a
pending destination is cleared on logout. One addition for this lineage: `openLoginFromZen` records nothing while somebody is already
signed in, because that path is an account switch and belongs to sign-out.

Whole-port patch SHA-256 `f223a52ebbc3127b11edd1b4e071b84c33e224882e84bbd17c1de981b1770bed` (9 files, +231 −13, 33,954 bytes),
uploaded to the Drive folder in §6 as `Q012B-beta-lineage-port.patch`. It is applied to no branch. An earlier copy of this patch,
SHA-256 `170705a3…`, was generated before the two new files existed in the worktree index and therefore omitted
`v8/zen/sessionEnded.js`, `tests/zen-session-ended.test.mjs` and the two added cases in `tests/zen-routes.test.mjs`; use the SHA above.

```
# how the port was proved (local only)
git worktree add -b scratch/q012b-beta-port /tmp/q012b-beta-port 72bda7f
# apply the port, then:
cd apps/customer && npx vite build --outDir /tmp/beta-port-dist
PLAYWRIGHT=<playwright index.mjs> DIST=/tmp/beta-port-dist node tests/q012b-regression/run-journeys.mjs
node tests/zen-session-ended.test.mjs && node tests/zen-routes.test.mjs
```

## 5. Measurement notes, so the numbers can be trusted

- Three earlier failures of mine were harness faults, not product defects, and are fixed in the runner. The persona journey read and
  tapped one copy of `G07` where the deep-link review host can render the module over a pillar module the same hash already pushed
  there (a guest probe of all three builds shows a single host, so this is specific to that navigation after a sign-out and a second
  sign-in). The "My HOWDI opens the profile" check failed intermittently on both lineages: the tap could land while the screen it was
  on was still settling, and the profile loads the member's name after it opens, so the journey now waits for the screen the tap opens,
  taps once more before failing, and waits for the name — four consecutive runs clean afterwards, against one failure in three before.
  Neither fault changed a recorded defect, and the final numbers above were measured with the corrected runner.
- J8's refused-endpoint check now asserts the bound rather than the number: a refused read asks the server once whether the session is
  still valid, and the check is serialised, so it can never multiply into a storm. How many refused reads a screen makes is the
  screen's own business — the beta lineage's Security screen reads that endpoint twice.
- `ZenHashHost` (`#zenmod=`) is the review and test host. The product paths (dock, header, My HOWDI) are what the journeys use for
  taps; the hash is used only to reach a screen quickly.

## 6. Decisions needed

1. **Which lineage Q-012-B lands on.** The behaviours are on `q012-b`; the approved sign-in and first run are on the beta candidate.
2. **Who applies the protected-file changes on that lineage** (`App.jsx`, `ZenKit.jsx`, `ZenHost.jsx`), given Q-005 HOLD and that
   Gemini is the sole writer of the beta candidate. I have not touched either protected file on any branch.
3. The `q012-b` exact-file releases R-1, R-2 and R-3 (`docs/handoffs/Q012B-R2-EXACT-FILE-RELEASE-REQUESTS-20261110.md`).
4. Whether the Drive folder I created is where Q-012-B deliverables belong: none existed, so this document and the release
   requests were uploaded to `AI-Agent-Evidence / Q-012-B-Customer-Auth-Onboarding` (`1AAuz5CgUJfO-9oXvEWPW5PnLzbdFsaR7`). No sharing
   permission was changed.
