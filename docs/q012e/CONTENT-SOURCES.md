# Q-012-E content provenance and acceptance ledger

Date: 3 November 2026 (Asia/Calcutta). Authority: the Founder’s Q-012-E directive authorizes designing, writing and implementing EXT-0115–EXT-0121 in Zen V2. It does not approve publication of legal policy or a new provider integration.

## Inspected source

Repository: `bhaskarriazz/HOWDI-SuperApp`. Available `main`: `5f3af8c764a8d54773f0a7d9cc3c9a9bdd4710c6`, an imported frozen baseline. Zen V2 implementation reference and isolated branch parent: `5e14cbb0ebd6b8ae4d387366ebd54bff0b933d95`, tree `cf0d5abc3f58625259437bb3d4014d0b59591f3b`, from `claude/zen-v2-completion`. This is an available source checkpoint, not a claim to possess Claude Main’s latest unpublished work.

Read before writing: repository AGENTS.md; docs/HOWDI-MASTER-ROOT-MAP.md; docs/CURRENT_BUILD_STATUS.md; docs/HOWDI_Identity_Access_Development_Foundation.md; backend/v8-customer-support.cjs; ZenKit.jsx; zen-kit.css; zenRoutes.js; HomeMore.jsx; HomeGrow.jsx; SparkScreens.jsx; zenApi.js; V8System.jsx and v8.css. The older identity foundation contains superseded public-ID wording; AGENTS and the later root-map addenda take precedence. No internal identifiers are exposed by this module.

| Content source key | Verified reference and scope |
| --- | --- |
| Q012E | Founder directive in this session: six pillars; deterministic FAQ assistant; mock-only Spark provider; no secrets; no fabricated vacancies, contacts or policy promises; draft policy review |
| AGENTS-IDENTITY | AGENTS.md Identity: one account, multiple capabilities; public @username; private internal identifiers |
| AGENTS-SECURITY | AGENTS.md Authentication and security: authenticated session authoritative, secrets prohibited |
| ROOT-41-42 | Master Root Map sections 41–42: visitor and sign-in journey as architecture, not provider readiness |
| ROOT-37 | Section 37: profile and one shared identity |
| ROOT-OCT | Locked October 2026 addendum: Connect, Shop, Spark, Move, Work, Learn; organisation contexts planned; Move unavailable until real rides exist |
| ROOT-4-12 | Sections 4–12: Connect’s architecture and content/profile journeys; availability explicitly qualified |
| ROOT-16, ROOT-18 | Shop journey, storefront and vendor capability |
| ROOT-23, ROOT-51, ROOT-ROLE | Worker onboarding; shared account and role-state requirements |
| ROOT-24-31 | Learn journey architecture; live classes require an actual connected provider |
| ROOT-39, ROOT-39-40, ROOT-40 | Account privacy/security and contextual support architecture; no inference of completed rights workflows |
| ZEN-ROUTES | zenRoutes.js: existing worker/vendor application destinations and role routing. No routing changes made |
| STATUS-PAYMENTS | CURRENT_BUILD_STATUS.md: external gateway/bank money movement is not integrated. v8-customer-support.cjs: money paths fail closed |

FAQ source keys are attached to every article in knowledge.mjs. The public assistant links to readable FAQ articles, not internal engineering documents. This is curated guidance written under the directive; it has not received independent editorial or legal approval. No external search or AI provider supplied these answers.

## Existing / partial / missing audit

| Area | Audit result | Implementation decision |
| --- | --- | --- |
| Zen V2 cards, buttons, notices, colors and theme | Existing | Import unchanged ZenKit and its CSS |
| Account support navigation | Existing routeAccountTab maps support/help to home G23 | Export new public routes separately; do not replace G23 or App routing |
| Existing Spark assistant | Existing, mock-only per directive | No edit, import or provider invocation |
| These seven public route implementations | Missing in inspected Zen file tree | New isolated `zen/public` module |
| Public contact submission contract | Not verified; backend/v8-customer-support.cjs is a shared preview helper, not evidence of a public inquiry API | No network submission. Direct request to Codex Main: issue #73 |
| Production data inventory, legal entity, retention, rights procedures and privacy contacts | Unresolved | Explicit draft markers; publication blocked |
| Vacancies and recruitment contacts | None supplied or verified | Clear empty state; no application action |
| EXT tracker mapping | This directive supplies IDs EXT-0115–EXT-0121; no newer workbook containing these IDs was located | Local ledger records the mapping. No claim that a master workbook was updated |

## Review ledger

| ID | Export | Status / outstanding acceptance |
| --- | --- | --- |
| EXT-0115 | HelpCenter | Implemented for review; Founder visual/editorial and host integration acceptance pending |
| EXT-0116 | FAQ | Implemented for review; editorial acceptance and future persisted feedback contract pending. Feedback is explicitly page-local |
| EXT-0117 | HelpAssistant | Deterministic FAQ lookup only; visual/editorial acceptance pending. Genuine AI remains outside scope |
| EXT-0119 | AboutUs | Mission/vision copy only; Founder editorial/visual acceptance pending |
| EXT-0120 | Careers | No verified openings; owner must supply positions and recruitment process before adding any |
| EXT-0121 | ContactUs | Local validation only; backend contract and approved form privacy notice pending (#73) |
| EXT-0118 | PrivacyPolicyDraft | Draft only; Founder/legal review, production inventory, effective date and publication authorization pending |

Execution followed the requested functional sequence: Help → FAQ → Help Assistant → About → Careers → Contact → Privacy. Shared draft content and styling were prepared in the same isolated changeset. No existing product screen, global shell, dock, provider, migration or Q-007 work was changed.
