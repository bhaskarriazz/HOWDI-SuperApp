# Q-012A — Studio renderer adapter contract (proposal for Gemini confirmation)

Status: PROPOSAL. Not implemented, not bound, not routed. Nothing here authorises a renderer in production.
Branch: `claude/q012a-site-studio`.
Inputs reviewed: Gemini `a660875` (`docs/handover/HOWDI-Q012D-FIVE-CANONICAL-RENDERER-SPECS.md` and
`HOWDI-Q012D-CANONICAL-TEMPLATE-CONTENT-CONTRACT-MATRIX.md`, corrected to the 80-character limit), and the Studio
source on this branch (`apps/customer/src/v8/zen/site-studio/studio-model.mjs`).

## 1. Why a new adapter, not the existing renderer

`ThemeStorefrontRenderer.jsx` (Gemini) renders a fixed storefront from `THEME_DOMAIN_DATA[tmpl-*]`. It does not read a
Studio draft's `sections`, `visible` flags, `heading` values or `theme`. It also uses a per-theme hex palette and
`--cobalt`/`--ink`/`--line` variables that do not exist in `zen-kit.css`. Its header states `MONEY_DISABLED` checkout and
simulated bookings. It is therefore not bound. The adapter below sits between the canonical draft and the presentation.

## 2. Identity

- Canonical template ID (`ST-FREE-001..015`) is the only ID stored in a draft and sent to the server.
- Presentation IDs (`tmpl-*`) are never stored, sent or shown to customers. They may only select static demonstrative copy.
- The canonical layout (`FREE_TEMPLATE_CATALOG[...].layout`) is the starting order only. The draft's `sections` order
  is authoritative after the first save.

## 3. Input (what the adapter receives)

The validated draft from `studio-model.mjs` (schemaVersion 1):

```
{ schemaVersion: 1, templateId: 'ST-FREE-0xx', title, theme: 'zen-blue-light' | 'zen-blue-dark',
  sections: [{ id: 'sec-N', type, heading, visible }], nextSectionId }
```

Section `type` is one of `hero, text, gallery, productGrid, faq, contact, footer`.

## 4. Output (view model, no DOM)

```
{ templateId, title, zenTheme, sections: [{ id, type, heading, visible, demo }] }
```

Rules:

1. **Order**: the output keeps `draft.sections` order exactly. Sections with `visible: false` are omitted from the
   rendered page (kept in the view model only for the preview list).
2. **Headings and title**: taken from the draft. The adapter re-checks length (80 characters, same as `clean()`) and
   control characters, and **refuses** an over-length value. It never truncates silently.
3. **Theme**: only `zen-blue-light` and `zen-blue-dark`. They map to Zen V2 tokens already in `.zk` (`--z-page`, `--z-card`,
   `--z-cobalt`, `--z-ink`, `--z-soft`). Gemini per-template hex palettes are **not** saved and are not used in the
   Studio output. They can be considered only as preview-only options, as WEB-007 does, and only with founder approval.
4. **Unknown template or theme**: refuse. There is no default fallback to another template (including `tmpl-pottery`).
5. **Demonstrative content**: `demo` is static copy keyed by canonical ID and section type. Every item is labelled
   `Illustrative` or `Sample` in the output, and no item states a verifiable fact (no ratings, years of experience,
   conversion figures, availability, addresses, prices or dates presented as real).
6. **No actions**: CTAs and forms render as disabled elements with the text "Not available yet. Nothing is sent." The
   adapter exposes no submit handler, no `fetch`, no `XMLHttpRequest`, no `localStorage`, and no booking, RSVP,
   checkout or payment path.
7. **Empty states**: the copy from Gemini's spec may be used, marked as demonstrative.

## 5. Gemini items this contract needs confirmed

| # | Question | Why it matters |
|---|---|---|
| G1 | Does `tmpl-pottery`'s pottery-only branch (line ~371 of `ThemeStorefrontRenderer.jsx`) have a general variant for a Handmade Boutique? | ST-FREE-003 → `tmpl-pottery` stays **conditional** until answered. If there is no general variant, 003 needs its own copy. |
| G2 | `theme-mapping.js` still maps ST-FREE-006, 010, 012, 013, 014 to `tmpl-advisory`, `tmpl-fitness`, `tmpl-kisan`, `tmpl-salon`, `tmpl-mobility`. Spec Part 2 says these five must **not** be forced into ST-FREE-001..015. Which is correct? | The two Gemini documents contradict each other. Proposed: remove those five rows or mark them divergent and unmapped. |
| G3 | The spec's token names `--z-bg` and `--z-surface` do not exist in `zen-kit.css`. Confirm the mapping to `--z-page` and `--z-soft`. | Otherwise the spec would reference undefined variables in dark and light modes. |
| G4 | The mapping's "Default Title" values (for example "Minimalist Portfolio" for ST-FREE-001) differ from the Studio names ("Creator Portfolio"). Confirm that Studio's names are authoritative for ST-FREE, and that default titles are for display only. | The draft title is user-set, 80 characters max. Defaults must not overwrite the canonical name. |
| G5 | Confirm the adapter may ignore per-template palettes and use only the two Zen tokens. | Required by the saved-token rule (`zen-blue-light`, `zen-blue-dark` only). |
| G6 | Remove or relabel these claims before any use: "+38% conversion", "12+ Years Experience", "IIT-JEE & Board Top Scores", "🟢 Available"/"Demo Availability", "Free Community Registration", "15–17 November 2026" and "Shilparamam, Hyderabad". | They read as verifiable facts. The spec labels them "illustrative", but a customer could publish them. |

## 6. Test plan (to run once Gemini confirms G1–G6)

Mock-backed or pure unit tests only. No network, no PostgreSQL, no RLS, no financial acceptance.

- Order: the output sections equal the draft order for a reordered draft.
- Visibility: a `visible: false` section is absent from the rendered page.
- Length: an 81-character heading is refused, not truncated; an 80-character heading passes.
- Unknown template (`tmpl-pottery`, `ST-FREE-016`) is refused.
- Theme: only the two Zen tokens are accepted; any other value is refused.
- No actions: a fetch spy records zero calls while rendering all 15 templates; `localStorage` spy records zero writes.
- Dark and light: the same output, with the theme applied only through a `data-theme` attribute and Zen tokens.
- Empty state: a template with no demonstrative items shows the empty-state copy.

Evidence for these tests would be contract-double/unit evidence only. Browser screenshots and founder visual approval are
separate and pending.

## 7. Not in scope

- Binding `ThemeStorefrontRenderer.jsx`, `studio-shared.jsx` or `theme-mapping.js` into Studio routing.
- Any change to the Zen shell, dock, or another agent's screen package.
- Any merge, deployment, hosting, DNS or financial activation. Q-007 remains HOLD.
