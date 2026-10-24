# HOWDI implementation roadmap (recovery proposal, 24 Oct 2026)

Status: PROPOSAL ONLY. Implementation is on hold. Each step needs founder approval before work starts. Nothing here is a commitment or a closure.

## Stage R0: recovery (current)
1. Founder supplies the 13 security gate list and closure criteria.
2. Founder decides the seven open items in HOWDI-FOUNDER-DECISIONS.md.
3. Founder decides whether the cream palette is intended; if not, the App.css `:root` background is a candidate for a separate, approved fix.

## Stage R1: verification
4. Runtime pass for the six legacy keys and the legacy My HOWDI panels (`?legacy=1`).
5. Runtime pass for Zen deep links, using in-app navigation (cold `#zen=` loads are unreliable).
6. Per-screen review of the 180 pending proposals in HOWDI-PENDING-PROPOSALS-180.csv, each recorded as approve, reject or defer by the founder.
7. Review codex `30a7733` file by file. It must not be merged; port only reviewed backend hunks after approval.

## Stage R2: gated implementation (only after approval)
8. Migration requirements (not retirement): referrals, membership, messages, offers, gifts and feedback must be migrated into Zen V2 before any legacy removal. Each needs a Zen V2 design decision from the founder.
9. Blocked and provider-dependent items (68 Blocked rows, 8 BLOCKED-PROVIDER) need provider approvals before work.
10. B1-01 release review: founder reviews docs/acceptance/B1-01-defect-record.md.

## Stage R3: release gates (not started)
11. All 13 security gates, each closed only with independent acceptance.
12. No push, merge or deployment without a separate founder instruction.
