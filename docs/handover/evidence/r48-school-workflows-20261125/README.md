# R4.8 School workflow browser evidence

This evidence is for isolated branch `cw2/r48-school-workflows-20261125`, based on `aa30ca8f6ea513106825df169d493ed529eec572`.

The browser flows used the mounted Customer Vite application, `backend/server.js`, authenticated disposable fixture accounts, and isolated PostgreSQL database `howdi_r48_school_disposable_preview`. No API response was mocked. The fixture accounts use random `example.test` addresses and were created only in that disposable database. `MONEY_DISABLED=true`; no production database or migration was involved.

`verification.json` combines the four browser checks from the first passing run and the remaining two checks from a focused continuation. All six workflows have a 390×900 screenshot. The focused source and unit-test run is recorded in the parent implementation PR; this folder contains only browser evidence.

Screenshots:

- `edu004-390.png` — invalid academic-year date stays client-side; valid year create and confirmed activation persist.
- `edu005-390.png` — empty subject catalog and year-scoped subject creation.
- `edu006-390.png` — empty class list, year-scoped class creation, and section selection from the saved class.
- `ins003-390.png` — empty timetable and saved, refreshed year/class/section timetable.
- `stu007-390.png` — assigned teacher's empty notes list and successfully persisted/displayed note.
- `ins008-390.png` — reversed date range validation, then a real filtered attendance query with a genuine empty result.

The checks establish local authenticated integration against the disposable backend fixture. They are not beta-hosted or production acceptance.

Verification from this exact source diff before the browser harness-only follow-up: four focused school test files passed **25/25**, and the Customer Vite production build passed (429 modules; 2.81s; existing large-chunk advisory remains). The test and build logs are included. The subsequent code change was only to the new browser harness and did not alter application source.

Run the unit suite with:

```sh
node --test apps/customer/tests/howdi-school-journeys.test.mjs apps/customer/tests/howdi-school-education-complete.test.mjs apps/customer/tests/howdi-learn-edu006.test.mjs apps/customer/tests/school-auth-session-mounted.test.mjs
```

Build the Customer app with:

```sh
npm --prefix apps/customer run build -- --outDir /tmp/howdi-r48-school-build --emptyOutDir
```
