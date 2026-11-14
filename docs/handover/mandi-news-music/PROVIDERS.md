# Provider, rights and operating dependency matrix — 12 November 2026

Primary sources were read during this implementation. This records what was verified and what was not; it is not a claim that every catalogue or country is cleared.

| Provider/source | Permitted scope used here | Credentials / costs | Limits and caching | Actual verification / dependency |
|---|---|---|---|---|
| Incompetech curated recordings | Artist-published CC BY 4.0 original recordings and compositions; playback, attributed redistribution and Story synchronization. Three specific records only, not arbitrary uploads. | No API key or subscription; no paid no-attribution licence purchased. | Unmodified MP3 copies are bundled; attribution/artist source/licence retained. CC permissions apply to these copies; no DRM/additional legal restrictions. All other music sources remain disabled. | Original public metadata, artist's track licence rendering and licence page checked. SHA256 + ffprobe duration recorded per file; all three actually decoded/played by native Chromium. Album metadata absent; provider collections are labelled collections. No regional-language catalogue was inferred. |
| Jamendo | NOT ENABLED. API access is separate from track CC permissions. | Requires application registration/credentials and commercial-use clearance for HOWDI. No new key or paid service activated. | Terms restrict offline-oriented caching; future integration must enforce API quotas, branding and each recording's rights. | Official API terms clause3.3 inspected. Free non-commercial developer access is not assumed to authorize commercial HOWDI/Stories. |
| Internet Archive | NOT ENABLED. A collection's availability/uploader tag alone is insufficient. | No account or service activation. | No recordings cached/imported. | Official Rights FAQ does not guarantee uploaded items' copyright status. Needs recording/composition and intended-use/jurisdiction verification per item. |
| Public-domain / CC0 recordings | Adapter policy supports a separately verified CC0 record; none imported in this release. | None enabled. | No sheet-music-to-recording assumption, no universal public-domain claim. | Specific recording and territorial status not verified; NOT RUN. |
| Other Creative Commons | Only reviewed CC BY4/CC0 policy admitted; NC/ND/unknown and incomplete recording/composition grants rejected. | No paid API activated. | Story selection requires synchronization clearance in addition to playback and local redistribution rights. | Negative rights tests, bounds and malicious reference tests PASS. Share-alike and other licences require a separate compatible-use review. |
| Mandi Price API / data.gov.in | Read-only observations, source/date/unit attribution; no present-day quote, inferred district distance, trade or invented price trend. | Keyless source specified by founder's existing MANDI-API-SPEC. Underlying government data GODL-India reviewed. No paid API. Separate operator commercial SLA/terms were not found; no SLA claim. | Live headers verified **100 requests/900 seconds/IP**. Application budget60/900s/process, public deduplicated cache, metadata24h/prices5m, max128 keys, response1.5MB cap. Main must coordinate the budget across replicas sharing an egress IP. | Live states5, price observations200 and actual history returned200. Latest observed price date **2026-10-16**, not today. Covers Maharashtra/UP/Punjab/MP/Karnataka; excludes Telangana. Crop-list endpoint returned only7 names even while Onion prices existed; exact typed crops plus source suggestions preserve supported queries. |
| GDELT Project DOC2 | Metadata headline/link list only, credited and linked to GDELT; no publisher article body/image fetching, paid access bypass or copied full articles. | Keyless. Official Project terms permit dataset reuse, including commercial use, with attribution. This is GDELT Project, not a paid GDELT Cloud product. | Conservative application throttle6s, budget120/900s/process, query cache90s, bounded responses and Retry-After. A universal official hard quota was not verified. Publisher HTTPS links are normalized; local/IP/credential-bearing/unsafe links rejected. | Normalization/route/UI contract tests PASS. Live API returned upstream502/unavailable; real headline availability **NOT VERIFIED**. Error display/retry verified with actual live route. Language filters/search are implemented; live language results unverified. |
| NewsAPI.org | NOT ENABLED. | No key or paid plan activated. | Developer plan cannot serve staging/production (including internal). | Official pricing/terms inspected; not a free production fallback. |

## Primary references

- Artist machine-readable catalogue/rights: https://incompetech.com/llms.txt
- Artist licence and credits: https://incompetech.com/music/royalty-free/licenses/
- Per-record source pages/MP3 URLs/hashes: `shared/music/catalogue.json`.
- CC BY4: https://creativecommons.org/licenses/by/4.0/
- Jamendo API terms: https://devportal.jamendo.com/api_terms_of_use
- Internet Archive rights: https://archivesupport.zendesk.com/hc/en-us/articles/360014759692-Rights
- GODL India: https://data.gov.in/Godl ; https://www.data.gov.in/terms-of-use
- Existing founder-supplied Mandi API spec: Drive file `1fhrQDs_Z2IKhPfXpEozFH1Aic9cKXGEe` (retrieved, not requested again).
- GDELT data terms: https://www.gdeltproject.org/about.html#termsofuse
- GDELT DOC2 API: https://blog.gdeltproject.org/gdelt-doc-2-0-api-debuts/
- NewsAPI pricing/terms: https://newsapi.org/pricing ; https://newsapi.org/terms

Audio is royalty-free under the stated licence, not public domain or claimed copyright-free. Artist attribution accompanies playback and Story excerpts; modified excerpt/synchronization is identified. Browser/OS background support and application hosting acceptance are separate from copyright clearance. Original third-party rights, personality rights and lawful-use obligations are not waived.
