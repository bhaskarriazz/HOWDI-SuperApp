# Q-009-A-R1 — Founder visual approval record

**Status:** FOUNDER VISUAL APPROVED (recorded 2026-11-01)
**Package:** Q-009-A-R1 Personal Background Customization visual proposal
**Recorded by:** Claude Code (Q-009 owner), on founder instruction

## What is approved
The founder approved the visual design for the personal background on:
- Home
- Personal Profile (own view; visitors see the standard profile)
- The proposed supported Connect surfaces:
  - Connect feed
  - Own profile tabs
  - Search and Discover
  - Notifications list

The approval covers all 120 frames (A01–A14, with A09 split into A09a and A09b; 390, 768, 1280 and 1440 px; light and dark).

## What this approval is not
It is not authorization to implement, merge, migrate or deploy. No code changes are authorized.

## Frozen visual baseline (do not modify; any change needs a new revision)
| Item | SHA-256 |
|---|---|
| `Q009-A-R1-personal-background-package.zip` (134 entries) | `720c4ab864381237905d7a6d13597b2b7b310d004ef042dcd408691bec37eb82` |
| `Q009-A-R1-personal-background-review.pdf` (18 pages) | `258dc1c0b9701c9604c3a75f0f9936ae265ccd6f0a59882c9b975956eff67c47` |
| `SHA256SUMS.txt` (per-file sums, verified OK) | `2addb383ff4095f41a931ef1a20370c6fee601a0622f53da5bfd0ce2389029ff` |
| `frames/` (120 PNG; sha256 of the sorted per-file list) | `41e4c9a85d35cc1226146b62ad822dbb882b6b4087ae81c648e9e890ec844b1b` |
| Zen V2 kit used (`zen-kit.css`) | `cd0076de83372dc9a5e4ed65a030e974896c0deacf25a281724d42af9b850c32` |

Q-009-R4 Set A + Set B (112 frames) are separate and unchanged. Their fingerprint is `469d586feef3589ab9276510edef3e1b56fd27132b06e500b344ab79529cf270`. That package's own approval status is not changed by this record.

The frames still show the "VISUAL APPROVAL PENDING" banner because the approved files are frozen as delivered. This record is the approval evidence.

## Still pending, outside the scope of this approval
1. **Q-010 security review:**
   - account isolation (`howdi.bg.v1:<owner>`)
   - local image storage, the 15 MB limit and metadata stripping
   - deletion, including whether sign-out deletes the files
   - the "session ended" event, behaviour behind App Lock and the offline fallback
   - confirmation of the protected-surface list
2. **Accessibility:**
   - contrast correction F1: the HC light accent `#1948C5` measures 6.99 on the page against a 7:1 target. The options are to keep it on cards only or adopt `#1742B8`, which measures 7.74.
   - re-verification after the fix
   - a real-device screen-reader pass
3. **Commercial decisions:**
   - advanced custom colours
   - multiple saved presets
   - extra effects
   - HOWDI gradient and pattern backgrounds
   - confirmation of the proposed-free items: brightness and blur, accent suggestions, and one saved style
4. **Chats, channels, groups and shared-room wallpaper:** not approved. These need separate founder review and an approved sharing rule.
5. **Q-007 integration approval:** HOLD.
6. **Implementation:** HOLD. Q-009 build, merge, migration and deploy are all not authorized.
