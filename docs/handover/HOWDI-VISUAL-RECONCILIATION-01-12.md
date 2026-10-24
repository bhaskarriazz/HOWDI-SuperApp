# Visual reconciliation 01–12 (24 Oct 2026)

Status: review evidence only. Every row is founder approval PENDING. Runtime verification is not visual approval.
Board authority: review/board/founder-board-01-12.png and review/board/crops/.
Captures: review/sequence-390/light and /dark (390 px). Script: review/sequence-390/capture-sequence.cjs. Synthetic account, disposable DB, OTP read from the test log and never saved.

Full table: HOWDI-VISUAL-RECONCILIATION-01-12.csv (nine required fields per row).

## Summary
- 01 launch: DELTA. Runtime dark navy; board bright blue. Copy differs ("Many opportunities" vs "Many possibilities").
- 02–04 onboarding: runtime white cards; board 03/04 blue. 02 not yet compared to crop.
- 05 sign-in: runtime matches copy; crop comparison not done in this pass.
- 06 create account: DELTA. Board includes password; runtime create step has none.
- 07 enter code: broadly matches; not pixel-compared.
- 08 set password: captured; not compared to crop.
- 09 handle: DELTA in heading copy ("Choose" vs "Pick") and missing "Step 1 of 2".
- 10 location/role and 11 interests: NOT CAPTURED. Runtime went from handle to an unmapped "Explore All" screen.
- 12 home: DELTA. Board shows stories row, welcome banner, community feed; runtime shows greeting, daily quote and empty state. Kept separate from onboarding table.
- Unmapped: "One identity. Many opportunities." post-handle screen with Explore All. Not on the board sequence.

## Not done
- No design changes made. No approval marked. No commit, push, merge or deploy.
- Board crops 02–05, 07–08 not yet compared side by side.
- Screens 10 and 11 need a reachable path.
