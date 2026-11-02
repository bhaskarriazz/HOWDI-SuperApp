# Q-012A — Gemini theme compatibility review (documentation only)

Status: review only. Nothing is bound, routed, imported or integrated.
Branch: `claude/q012a-site-studio`.
Source reviewed (read-only): `origin/gemini/q012-studio-learn-catalog`, head `a660875`, files
`apps/customer/src/v8/studio/ThemeStorefrontRenderer.jsx` and `apps/customer/src/v8/studio/studio-shared.jsx`,
and `apps/customer/src/v8/studio/theme-mapping.js` (last change to `theme-mapping.js`: `7c0edb5`).

Not in this worktree: the Gemini files are not checked out here. No file in this branch depends on them.

## 1. Canonical mapping

`CANONICAL_THEME_MAP` in `theme-mapping.js` is a 15-entry, one-to-one mapping from Studio canonical IDs (`ST-FREE-001..015`)
to Gemini presentation IDs (`tmpl-*`). Its reverse map is derived, so the two directions agree.

The Studio side is `FREE_TEMPLATE_CATALOG` in `apps/customer/src/v8/zen/site-studio/studio-model.mjs`. Its category
is the basis for the alignment judgement below.

## 2. Classification (judgement by category and name, not by rendering)

Aligned: the Studio category and the Gemini theme describe the same kind of business. **10 IDs**.

| Studio ID | Studio name (category) | Gemini ID | Gemini name | Verdict |
|---|---|---|---|---|
| ST-FREE-001 | Creator Portfolio (CREATOR) | tmpl-creator | Creator Portfolio & Print Shop | Aligned |
| ST-FREE-002 | Local Shop (RETAIL) | tmpl-boutique | Minimal Boutique Retail | Aligned |
| ST-FREE-003 | Handmade Boutique (RETAIL) | tmpl-pottery | Artisan Pottery Pro | Aligned, borderline (see note A) |
| ST-FREE-004 | Service Professional (SERVICES) | tmpl-services | Urban Home Services & Fix | Aligned |
| ST-FREE-005 | School Noticeboard (EDUCATION) | tmpl-academy | Kala & Gurukul Academy | Aligned |
| ST-FREE-007 | Startup Landing (STARTUP) | tmpl-tech | NextGen Tech & SaaS Showcase | Aligned |
| ST-FREE-008 | Farm Produce (FARM) | tmpl-harvest | Organic Harvest Direct | Aligned |
| ST-FREE-009 | Restaurant Menu (HOSPITALITY) | tmpl-bakery | Artisan Sourdough & Cafe | Aligned |
| ST-FREE-011 | Community Group (COMMUNITY) | tmpl-community | Community NGO & Rural Uplift | Aligned |
| ST-FREE-015 | Clinic Information (SERVICES) | tmpl-wellness | Holistic Wellness Clinic | Aligned |

Mismatched: the Gemini theme describes a different business from the Studio template. **5 IDs**. These stay isolated.

| Studio ID | Studio name (category) | Gemini ID | Gemini name | Why it mismatches |
|---|---|---|---|---|
| ST-FREE-006 | Independent Teacher (EDUCATION) | tmpl-advisory | Legal & Chartered Advisory | Teacher is education; advisory is legal and financial. |
| ST-FREE-010 | Stay & Travel (HOSPITALITY) | tmpl-fitness | Apex Athletics & Yoga Studio | Lodging and travel vs fitness. |
| ST-FREE-012 | Freelancer Profile (CREATOR) | tmpl-kisan | Kisan Direct Agri Hub | Freelancer profile vs an agricultural hub. |
| ST-FREE-013 | Showroom (RETAIL) | tmpl-salon | Glow Beauty & Organic Salon | Showroom vs a beauty salon. |
| ST-FREE-014 | Event Showcase (COMMUNITY) | tmpl-mobility | City Bike & EV Mobility Hub | Event showcase vs mobility. |

Note A: `ST-FREE-003` (Handmade Boutique) maps to `tmpl-pottery`. The renderer has a pottery-only branch (line ~371,
`themeId === 'tmpl-pottery'`), so this pairing depends on that special case. It is counted as aligned but should be
confirmed by the Gemini owner before any use.

## 3. Renderer compatibility findings

These findings come from reading the code. They were not checked by rendering the component.

1. **Sections are not consumed.** `ThemeStorefrontRenderer` renders a fixed storefront from `THEME_DOMAIN_DATA`, keyed by
   `tmpl-*`. It does not read a Studio draft's `sections`, `visible` flags, `heading` values or `theme` token. A Studio
   draft therefore cannot drive this renderer without a new adapter.
2. **Theme tokens differ.** Studio stores only `zen-blue-light` and `zen-blue-dark`. The renderer uses its own palette
   (`template.paletteTokens` with hex fallbacks) and Tailwind/CSS variables such as `--cobalt`, `--ink` and `--line`.
   Studio's Zen tokens are not mapped to these variables.
3. **Props expected by the renderer:** `template, onAddToBag, onBookSlot, onShowToast, bagCount, setIsCartOpen`.
   Studio's screens do not supply these; they would need a host that supplies them.
4. **Commerce is simulated.** The renderer's header says `MONEY_DISABLED: simulated items, bookings, and checkout`.
   Using it in Studio would show simulated checkout. That conflicts with Studio's "nothing is sold or charged here"
   rule and must not be exposed to customers.
5. **Import dependency:** `studio-shared.jsx` (`ZBtn`, `ZPill`). It is a separate component family from `ZenKit.jsx`.
6. **No persistence or network calls found** in either file (`localStorage` and `fetch` not present). This is a
   read-only check of two files only.

## 4. Decision and what is not done

- No mapping is bound in production routing, no Gemini file is imported, and no theme is exposed to customers.
- The five mismatched IDs remain isolated. They should not be used for any Studio template without a new mapping decision.
- Aligned IDs may be reviewed for component compatibility only. Finding 1 above means a Studio-to-renderer adapter is
  required first. That adapter is new shared work and needs Claude Main's review.
- Gemini's recovered files are preserved but not integrated (founder decision still pending).
- Founder visual approval of any Q-012A theme screen is still pending.

## 5. Evidence

- Reading only. No tests run against the renderer. No browser evidence exists for it.
- The mapping and the Studio catalogue were compared by reading the source text in this session.
