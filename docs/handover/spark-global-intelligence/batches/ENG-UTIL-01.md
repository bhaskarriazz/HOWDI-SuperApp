# ENG-UTIL-01 — Device-local QR utility

**Status: Implemented locally; provider-based utilities remain gated.**

- Added Spark screen `SP10`, reachable through the existing internal Utilities tab. `SP10` contains an on-device text/URL QR encoder using the already-installed `qrcode` package.
- Create, edit, Clear and Download PNG work without a backend request. Input is bounded to 2,048 characters, encoded only in component memory, and discarded when leaving the screen.
- The output is not an HPay QR and does not create a payment, transaction, order or server record.
- Weather & Kisan and Learn/Knowledge open the isolated existing Spark screens. Provider-backed weather, plant ID, transit, food, PIN lookup, holidays and public-domain books remain explicitly unavailable pending source-specific terms, attribution, quotas, caching and security review.

## Evidence

Mounted React fixture interaction verifies QR generation, local data URL output, PNG download target, Clear behavior, unmount/navigation clearing, no QR API request, and no horizontal overflow. Responsive Light/Dark screenshots cover 390, 768, 1280 and 1440px for Learn, Kisan and Utilities. The fixture session is synthetic; screenshots are not authenticated acceptance or Founder approval.

## Existing contracts and dependencies

No backend contract is consumed by QR. Provider utilities need an approved provider, contract, rights and policy review before implementation. Existing HPay QR/payment functionality is not modified or activated.
