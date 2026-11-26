# API and provider status

| Capability | Existing contract reused | Frontend status | Runtime/rights status |
|---|---|---|---|
| HOWDI community articles | `GET /api/connect/home?sections=trendingArticles` (K5A) | Implemented with loading, empty, error/retry and public article navigation. K5A applies the viewer's publication/visibility rules; guest responses remain public-only. | Local browser uses a synthetic response. Authenticated database acceptance is outstanding. |
| External news discovery | `GET /api/v8/smartview/search?q=…` via `smartviewApi.js` | Implemented as an explicit signed-in user action for World, India, Telangana or typed Local queries. Honest unconfigured and provider-error states are preserved. | Existing backend requires `BRAVE_SEARCH_API_KEY`; no key is added or inspected and no live query was issued. Brave commercial terms, billing/quota, retention/caching and beta authorization have not been reverified in this branch. |
| External article open | Existing SmartView screen `SV02`, `classify()` and backend safe URL boundaries | Result link opens the existing SmartView screen, not a new iframe or network client. | Test iframe request was intercepted at `news.example.test`; no real publisher was opened. |
| Publication time | SmartView search contract currently returns title, URL, domain and snippet only | UI displays `Publication time unavailable` on external results; it does not infer a timestamp. | Requires an approved source field/provider contract to show a verified time. |
| Read aloud | Existing `SV05` local `speechSynthesis` reader flow | Reused; not changed. | Device/browser support only; no external voice provider. |
| Official videos | No verified official-provider consumer contract in this slice | Disabled in Spark internal navigation. | Provider API, commercial terms, keys/quota and embed requirements need verification. |
| Learn / general knowledge | Existing HOWDI Learn `L01` route and SmartView `SV01` | Enabled as a source-backed navigation bridge; no additional search/result client is added. | Runtime depends on host navigation and the existing SmartView provider configuration. |
| Structured knowledge / research | Generic SmartView search exists; no verified Wikipedia/OpenAlex/World Bank consumer was added here | Clearly labelled unavailable in `SP08`; no sample results. | Source licensing, attribution, caching, quotas, security and provider-specific contracts remain to be checked. |
| Kisan profile context | Existing `GET /api/kisan/profile` via `useKisanProfile(ctx)` | `SP09` reads the signed-in person's own saved area/language and links to the existing Kisan profile screen. | Browser fixture is synthetic. Authenticated permission/account isolation still needs backend verification. |
| Weather forecast | No verified eligible provider consumer | Explicitly unavailable in `SP09`; no geolocation or inferred data. | Provider terms, source attribution, quota/cache rules and integration are not approved/verified. |
| Mandi and crop data | Existing role screen labels these unavailable; no live data contract is used by `SP09` | Explicitly unavailable; no sample prices/crop advice shown. | AGMARKNET or another approved source, attribution, freshness and quota/caching contract needed. |
| QR code generator | Existing installed `qrcode` package, browser-only | `SP10` encodes user-entered text/URLs in component memory and offers local PNG download; no API/storage/payment. | Local library only; no external provider or authenticated acceptance. |
| Plant ID, official transit, food lookup, PIN lookup, holidays, public-domain books | No verified provider consumer added | Explicitly unavailable; no sample results. | Each source needs current commercial terms, attribution, quotas, caching/retention and security review. |
| Spark voice | No verified voice routing/recognition contract consumed | Not activated by these screens. | Keep unavailable until source and permission contract are verified. |

## Privacy and data boundaries

- Community articles are accepted only when their public code is an `ART-` reference and their route exactly matches `/articles/<public-code>`.
- Account/session switching discards in-flight or previous external result UI. The CONNECT section is loaded again using the current session-bound `ctx.api` transport.
- Local news uses only the place typed by the user. The feature does not request browser geolocation.
- External publisher text remains a short provider-returned search excerpt. Full external pages stay in existing SmartView.
- No story/post/product/profile records are fabricated in production source; the synthetic test content exists only in the visible local fixture.
