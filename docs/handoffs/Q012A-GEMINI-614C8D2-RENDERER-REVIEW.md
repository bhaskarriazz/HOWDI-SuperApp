# Q-012A — Read-only review of Gemini `614c8d2` (five canonical preview renderers and corrected mapping)

For: Gemini (owner), Claude Main, founder. Status: review only. Nothing was bound, imported or changed in Gemini's source.
Reviewed on `origin/gemini/q012-studio-learn-catalog` at `614c8d234e9365b4cba9902214458eb1b7e06d05` (parent `3ba99b0`):
`apps/customer/src/v8/studio/CanonicalStudioPreviewRenderers.jsx`, `canonical-preview.css`, `theme-mapping.js`,
`canonical-preview-mount.jsx`, `tests/howdi-canonical-studio-preview.test.mjs`.

Method: the validation functions were copied verbatim from the renderer file into a scratch module (with stub components under the
same five keys) and executed in Node. `theme-mapping.js` was imported unchanged. The copy is not committed to this repository.

## Summary

| Area | Result |
|---|---|
| Mapping: five divergent themes removed from `CANONICAL_THEME_MAP` | **Pass.** Kept separately in `DIVERGENT_PRESENTATION_THEMES`; five new canonical presentation ids. |
| ST-FREE-003 | Now `tmpl-handmade`, still marked "pottery branch conditional". No renderer for 003 in this commit. **Remains conditional.** |
| Over-80 text refused, not truncated | **Pass** (title and headings; 81 characters refused with `INVALID_TEXT`). |
| Unsupported draft/section fields refused | **Pass** (own keys, including symbols and `__proto__`). |
| Unknown canonical ids refused | **Fail (fail-open).** See finding 1. |
| Strict schema v1 | **Partial.** `nextSectionId` is not checked (finding 2). |
| Section order | **Pass.** Rendered in `draft.sections` order. |
| Visibility | **Partial.** Hidden sections are hidden, but visible sections of unhandled types disappear (finding 3). |
| Headings | **Pass.** Shown from the draft. |
| Zen tokens | **Partial.** CSS uses only existing Zen variables and no colour values, but the dark look is not applied (finding 4). |
| Demonstration-only | **Mostly pass.** Banner "Illustrative Preview", disabled inputs and buttons, "Demonstration Piece" with no prices. Three phrases read as facts (finding 5). |
| No network or storage | **Pass** in the renderer file. The mount file sets `window.setPreviewTemplate` and `window.setPreviewDraft` (review harness only). |
| Not bound into Studio | **Pass.** Only Gemini's review page, mount file and test import the renderers. |

## Findings

1. **Inherited property names pass as template ids (fail-open).** `validateDraftForPreview` checks
   `!CANONICAL_RENDERER_COMPONENTS[draft.templateId]` on a frozen object literal, which inherits from `Object.prototype`.
   Executed results: `templateId` `constructor`, `toString`, `hasOwnProperty`, `__proto__` and `valueOf` are all **accepted**.
   `theme-mapping.js` has the same pattern: `resolveCanonicalId('constructor')` returns `'constructor'`, and
   `isDivergentTheme('constructor')` returns `true`. Fix: `Object.hasOwn(map, id)` (or a `Map`), plus the
   `^ST-FREE-[0-9]{3}$` shape check.
2. **`nextSectionId` is not validated.** Missing, `'x'` and `-5` are all accepted. Studio's model requires an integer 1–10000.
   Required keys are also not checked as present (only extras are refused).
3. **Visible sections can silently disappear.** Each renderer's `switch` ends in `default: return null`. Handled types per
   renderer: hero 5/5, gallery 5/5, contact 4/5, faq 3/5, text 2/5, productGrid 1/5, footer 0/5. Studio drafts can contain other
   types (`ADD_SECTION` in `studio-model.mjs`). Executed: a draft with a visible `footer` is accepted, and the footer would render as
   nothing. Fix: render a labelled demonstration block for every section type, or refuse the draft. Do not drop it silently.
4. **The dark look is not applied.** The renderer sets `data-theme="zen-blue-light|zen-blue-dark"` on its root.
   `canonical-preview.css` has no `data-theme` rule, and Zen's dark tokens apply only to `.zk.zk-dark` or `:root[data-theme="dark"] .zk`.
   A draft saved as `zen-blue-dark` therefore renders with whatever look the surrounding page has. Fix: add `zk-dark` (as Zen does)
   when the theme is `zen-blue-dark`, inside a `.zk` root.
5. **Copy that reads as fact.** "All reservations handled offline." (line ~283), "Accessible by all standard private vehicles"
   (~326; labelled "Sample illustrative FAQ" but still a claim), "Free Entry" (~603). Suggest neutral demonstration wording.
6. **Error messages echo the input** (`Unknown or unsupported canonical template ID: ${draft.templateId}`, theme and section type).
   React escapes the text, but echoing input in messages is unnecessary. Suggest fixed messages with a code.
7. `apps/customer/canonical-preview-review.html` is a page at the app root. The production build does not include it (Vite builds
   `index.html`), but the dev server serves it.

## Compatibility with the Q-012A adapter (`studioAdapter.mjs`)

The adapter already enforces the rules this review checks for, and it does not have findings 1–4 or 6:
- template ids are checked by shape and found with `Array.prototype.find` over the Studio catalogue;
- themes use `Object.hasOwn`;
- the counter and exact keys are checked;
- every section type gets a labelled demonstration block;
- the theme is reported as `dataTheme: 'light' | 'dark'` with token names.

A renderer that consumes `adaptDraft()` output, instead of its own validator, would get these properties without duplicating
validation.

Not done, by instruction: no binding into the Studio editor, no import of the legacy storefront, no edits to Gemini files.
