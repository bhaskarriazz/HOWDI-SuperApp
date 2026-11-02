# Q-012-E handoff to Claude Main

The seven screens are exported from `apps/customer/src/v8/zen/public/index.js`. No changes to App.jsx, Website Studio, ZenHost, zenRoutes, Spark or the global shell are included. Q-007 merge HOLD remains.

| ID | Host route requirement | Export / screen prop |
| --- | --- | --- |
| EXT-0115 | `/help` | HelpCenter / `help` |
| EXT-0116 | `/faq` and `/faq#<article-id>` | FAQ / `faq` |
| EXT-0117 | `/help/assistant` | HelpAssistant / `assistant` |
| EXT-0118 | `/privacy-draft` **preview/review only** | PrivacyPolicyDraft / `privacy` |
| EXT-0119 | `/about` | AboutUs / `about` |
| EXT-0120 | `/careers` | Careers / `careers` |
| EXT-0121 | `/contact` | ContactUs / `contact` |

## Host contract

Mount `PublicInformation({screen, navigate, articleId})` inside the approved shell’s content slot. It is a content surface using the shared `.zk` tokens; it does not mount a second shell, header, global assistant or dock. Preserve the existing shell and theme attribute (`document.documentElement.dataset.theme`). Reserve shell/dock space in the host; the module includes content-bottom padding but does not position shell elements.

`navigate(href)` must handle the allowlisted public paths above plus FAQ fragments. Ordinary anchor clicks are delegated; modifier clicks retain native link behavior. Pass the current decoded FAQ fragment as `articleId`. Use a stable navigation callback and remount on `screen` changes. Preserve Back/Forward and focus the new main region on route change. Permit guests without triggering authentication. Do not place these routes behind member or organisation guards. Unknown routes should follow the host’s 404 contract. The local preview harness demonstrates this adapter without changing App.jsx.

`knowledgeLoader` is an optional stable, trusted loader for controlled content fixtures/host-approved revisions; default is the bundled curated FAQ. It is not an API/AI integration contract. Loading, no-articles and error/retry states are separate. Search and topic filters work locally; an offline banner tells the truth about the loaded content. Full offline cold-load support requires the host’s caching strategy and is not claimed.

FAQ helpful/not-helpful selections, assistant conversation and inquiry fields stay in component memory. They do not persist or produce requests. Remounting/leaving discards them. Contact validation is explicitly local, with no submit API, email, ticket, attachment, success receipt or raw identity payload. The assistant refuses obvious potentially private codes before storing a question in its transcript. This heuristic is not a DLP guarantee; users must still follow the privacy warning. Strings are rendered as React text, never HTML.

PrivacyPolicyDraft must remain in review-only routing. Do not register it as an effective `/privacy` policy or publish the review harness. Founder/legal approval, backend/retention review and separate publication authorization are required.

## Direct backend request

Codex Main was directly requested to provide the secure inquiry contract in [issue #73](https://github.com/bhaskarriazz/HOWDI-SuperApp/issues/73). Required decisions: endpoint/method, guest/auth handling, schema/category allowlist, body/field limits, session identity, CSRF/Origin, abuse limits, idempotency, safe references, response/error shapes, timeout/uncertain delivery, logging redaction, retention and an approved form notice. No speculative endpoint was implemented. Feedback persistence and careers feeds also need separate verified contracts if required later.

## Local preview and reproduction

Use the repository’s approved React/Vite toolchain when available. No product package or lockfile change is included. In this environment, exact React 19.2.8, React DOM 19.2.8, Vite 8.2.2 and plugin-react 6.1.0 were installed into an external scratch test prefix, matching the inspected customer manifest. Playwright, axe and an npm-packaged Chromium are test-only dependencies. Nothing from that prefix belongs in the product commit.

Commands from repository root:

```sh
node --test apps/customer/tests/q012e/knowledge.test.mjs
vite build --config apps/customer/q012e-preview/vite.config.mjs
vite --config apps/customer/q012e-preview/vite.config.mjs
# In another terminal, with playwright and @axe-core/playwright available:
node apps/customer/tests/q012e/browser.mjs
```

The test runner supports `Q012E_PLAYWRIGHT_MODULE`, `Q012E_AXE_MODULE`, `Q012E_EVIDENCE_DIR` and `Q012E_CHROMIUM_MODULE` for externally installed tools. Harness fixtures `/faq?fixture=loading`, `empty` and `error` are evidence-only; no fixture switch is added to production components. The harness binds only 127.0.0.1:5179 and displays an isolated-review label. Screenshots show standalone component rendering, **not runtime integration proof inside Claude Main’s shell**.
