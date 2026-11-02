# HOWDI School OS — API contract v1.1

Status: **implemented and tested** against PostgreSQL 16 (`backend/tests/school-pg`, 42 checks).
Base path `/api/v8/school`. Everything here is live in `backend/school/*` on the branch `claude/school-os`.

This is the contract any client builds against — the HOWDI customer app, the separate HOWDI Admin application (Codex Main), or a
future school-side integration. It does not change without a version note at the bottom of this file.

---

## 1. How a request is authorised

```
Authorization: Bearer <HOWDI session token>     the person — always, no exceptions
X-HOWDI-Space: ORG-XXXXXX                       which school — on every route except the two invitation routes
Content-Type: application/json                  whenever a body is sent
```

* The **account** comes only from the session. A `user_id`, `tenant_id`, `role` or `capability` in a body or query string is ignored.
* The **school** header is a *selector*. On every request the server re-reads the membership, its role bundle and its capabilities
  from the database and checks them. A header for a school you do not belong to gives `403 NOT_A_MEMBER` — the same answer as a
  school that does not exist, so nothing can be probed.
* **Internal ids are never returned.** Clients address things by the school's own references: admission number, class label and
  section name, subject code, and the public codes `GRD-`, `INV-`, `IMP-`, `ASM-`, `FEE-` (`^[A-Z2-7]{6}$` after the prefix).
* Lists are paged: at most 50 items, with `next_cursor` (opaque). Pass it back as `?cursor=`.
* Dynamic path values are decoded once and must remain a single path segment. Malformed percent-encoding or encoded `/` and `\\` separators return HTTP 400 `INVALID_PATH`; clients should use the public codes in their canonical unencoded form.

### Response shape

```jsonc
// success
{ "status": "success", ...payload }
// failure
{ "status": "error", "code": "NOT_ALLOWED", "message": "Your role in this school cannot do this." }
```

`message` is written for a person to read and may be shown as-is. `code` is what a client branches on:

| code | HTTP | Means |
|---|---|---|
| `SIGN_IN_REQUIRED` | 401 | no session |
| `SPACE_REQUIRED` | 400 | the `X-HOWDI-Space` header is missing |
| `NOT_A_MEMBER` | 403 | not a member of that school (also returned for an unknown school) |
| `NOT_A_SCHOOL` | 400 | that Space is an organisation of another kind |
| `NOT_ALLOWED` | 403 | a member, but this role has no such permission |
| `NOT_YOUR_CLASS` | 403 | a teacher acting on a class they are not responsible for |
| `SECOND_PERSON_REQUIRED` | 403 | results need a different person for this step |
| `GUARDIAN_REQUIRED` | 409 | a student cannot activate before a guardian has confirmed |
| `INVITE_NOT_VALID` | 404 | the code is wrong, used, revoked or expired |
| `ILLEGAL_TRANSITION` | 409 | that step is not possible from the current state |
| `ALREADY_EXISTS` / `ALREADY_RECORDED` / `ALREADY_CLAIMED` | 409 | a repeat of something already done |
| `INVALID_INPUT` / `INVALID_CONTACT` / `INVALID_CODE` | 400 | the message says exactly what to correct |
| `ORG_NOT_READY` | 503 | the organisation database is not configured or not migrated |
| `SERVER_ERROR` | 500 | nothing else is disclosed |

---

## 2. Roles and what each may call

Capabilities, not role names, decide. The bundles for a school are `owner` (shown as **Correspondent**), `principal`,
`school_admin`, `hod`, `teacher`, `accountant`, `guardian`, `student`.

| Capability | Who has it | Used by |
|---|---|---|
| `members.view` | owner, principal, school_admin, hod | overview, lists, notices list |
| `members.manage` | owner, school_admin | membership changes |
| `school.structure` | owner, principal, school_admin | years, classes, sections, subjects |
| `roster.import` | owner, school_admin | imports, student invitations |
| `guardian.link` | owner, principal, school_admin | propose or end a guardian link |
| `attendance.mark` | teacher, hod | mark attendance (own classes only) |
| `attendance.view` | owner, principal, school_admin, teacher, hod | see a section's attendance |
| `homework.manage` | teacher, hod | set homework (own classes only) |
| `notice.draft` / `notice.publish` | teacher, hod / owner, principal, school_admin | notices |
| `marks.enter` | teacher, hod | create an assessment, enter and submit marks |
| `marks.review` | hod | review submitted marks |
| `marks.approve` / `marks.publish` | owner, principal | approve and publish |
| `fees.view` / `fees.record` | accountant (+ owner, principal view) | fee records |
| `child.view` | guardian | their own linked child, within consent |
| `self.view` | student | their own record |

---

## 3. Routes

### 3.1 Console

```http
GET /api/v8/school/overview?date=YYYY-MM-DD
```
```jsonc
{ "status":"success", "space":"ORG-ABC234", "year":"2027-28", "date":"2026-10-20",
  "students":412, "students_active":389, "staff":34, "sections":14,
  "attendance_today":{"marked":401,"present":377,"percent":94},
  "notices_draft":1, "results_waiting":2, "guardian_links_waiting":5,
  "fees":{"open":23,"open_amount":420000,"recorded_amount":1840000,"collection":"not_connected"} }
```
Counts only — the same screen serves 100 and 1000 students. `fees.collection` is always `not_connected` until a payment gateway is
integrated; a client must not render a "collect" action while it says so.

### 3.2 Structure — `school.structure`

```http
GET  /years
POST /years                        { "name":"2027-28", "starts_on":"2027-06-01", "ends_on":"2028-04-30" }
POST /years/{name}/activate        (no body; closes the previous active year)
GET  /classes?year=2027-28
POST /classes                      { "year":"2027-28", "label":"Class 8", "sort_order":8 }
POST /sections                     { "class":"Class 8", "name":"A", "class_teacher":"@kavitha" }
POST /sections/class-teacher       { "class":"Class 8", "section":"A", "teacher":"@kavitha" }
GET  /subjects?year=2027-28
POST /subjects                     { "code":"MATH", "name":"Mathematics" }
POST /subjects/teacher             { "class":"Class 8", "section":"A", "subject":"MATH", "teacher":"@kavitha" }
```
`year` is optional everywhere; it defaults to the active year (`409 NO_ACTIVE_YEAR` when there is none). A teacher is named by their
public `@handle` and must already be an active member of this school (`404 NOT_A_MEMBER` otherwise) — the route cannot be used to
look up anyone else.

### 3.3 Roster import — `roster.import`

```http
POST /imports          { "kind":"student"|"staff", "rows":[ … ] }          ≤ 2000 rows
GET  /imports/{IMP-…}?cursor=
POST /imports/{IMP-…}/rows/{n}    { "data":{ … } }  or  { "action":"skip" }
POST /imports/{IMP-…}/apply
POST /imports/{IMP-…}/purge
```

Student row: `admission_no, full_name, class, section, guardian_name, guardian_relation(mother|father|guardian), guardian_contact`.
Staff row: `full_name, role(principal|school_admin|hod|teacher|accountant), contact`.

Every row is validated and returned with per-field errors; nothing is created until `apply`. The uploaded contact number is **not**
stored: the job keeps a hash and a two-digit hint (`•••••87`).

`apply` creates roster records and invitations and returns **every one-time code exactly once**:

```jsonc
{ "status":"applied", "code":"IMP-K7AQZW", "kind":"student",
  "created":[ {"row_no":1,"admission_no":"A-101","guardian":"GRD-GDYMSI","invite_code":"R2XS-7ZCI-AU3S","invite_for":"…"} ],
  "skipped":[ {"row_no":3,"reason":"There is no section Z in Class 8."} ],
  "note":"Each invitation code is shown once, here. …" }
```

A client must show or print these immediately: HOWDI stores only their SHA-256 and cannot show them again. No password is ever issued.

### 3.4 Students and guardians

```http
GET  /students?class=&section=&status=&cursor=        members.view
GET  /students/{admission_no}                         members.view
POST /students/{admission_no}/invite                  roster.import   → the student's own one-time code
POST /students/{admission_no}/guardians               guardian.link   { "name":"…","relation":"mother","contact":"98765 43210" }
POST /guardian-links/{GRD-…}/revoke                   guardian.link
POST /guardian-links/{GRD-…}/consent                  the guardian themselves { "scope":"marks", "granted":true }
```

A student record never carries a contact number, and `GET /students/{no}` lists guardians by name, relation and status only.

### 3.5 Invitations — the only routes without a Space

```http
GET  /invites/preview?code=ABCD-EFGH-JKMN      → { "kind":"guardian","for_name":"…","school":{"code":"ORG-…","name":"…"},"expires_at":"…" }
POST /invites/claim                            { "code":"ABCD-EFGH-JKMN", "scopes":["attendance","homework"] }
```

Signed in, but not yet a member. The code is valid for 7 days and once only.

* `kind: "staff"` → joins with the role the school chose → `{ "joined":true, "as":"teacher" }`
* `kind: "guardian"` → activates the link, records a consent answer for **every** scope (those in `scopes` as given, the rest as
  refused) → `{ "joined":true, "as":"guardian", "link":"GRD-…", "consented":["attendance","homework"] }`
* `kind: "student"` → `409 GUARDIAN_REQUIRED` until a guardian has claimed their link for that student; then
  `{ "joined":true, "as":"student" }`

### 3.6 The day

```http
POST /attendance    attendance.mark + own class
     { "class":"Class 8","section":"A","date":"2026-10-20","period":0,
       "marks":[{"student":"A-101","status":"present|absent|late|excused"}] }
     → { "saved":3, "unknown":["A-999"] }
GET  /attendance?class=&section=&date=&period=        attendance.view
POST /homework      homework.manage + own class   { "class":"…","section":"…","subject":"MATH","title":"…","details":"…","due_on":"…" }
GET  /homework?class=&section=&from=                  homework.view
POST /notices       notice.publish, or notice.draft with "publish": false
     { "audience":"school|section|staff|guardians", "class":"…", "section":"…", "title":"…", "body":"…" }
GET  /notices?status=draft|published                  members.view
GET  /me/classes                                      any member → the sections and subjects this person is responsible for
```

Marking the same student again on the same date and period **corrects** the row; it never creates a second one. A future date is
refused. `period` 0 means the day's single roll call.

### 3.7 Results

```
draft ──submit──▶ submitted ──review:approve──▶ hod_approved ──approve──▶ principal_approved ──publish──▶ published
  ▲                   │                                                                                      │
  └───review:return───┘                                        a correction re-enters marks ─────────────────┘ (back to draft)
```

```http
POST /assessments                        marks.enter + own class   { "class":"…","section":"…","subject":"MATH","name":"Unit test 1","max_marks":25 }
GET  /assessments?state=&cursor=         members.view
GET  /assessments/{ASM-…}/marks          marks.enter
POST /assessments/{ASM-…}/marks          marks.enter   { "marks":[{"student":"A-101","score":23}, {"student":"A-103","score":null}] }
POST /assessments/{ASM-…}/submit         marks.enter
POST /assessments/{ASM-…}/review         marks.review  { "decision":"approve"|"return" }
POST /assessments/{ASM-…}/approve        marks.approve
POST /assessments/{ASM-…}/publish        marks.publish
```

* `score: null` means **absent**, not zero.
* The reviewer may not be the person who entered the marks; the approver may be neither (`403 SECOND_PERSON_REQUIRED`).
* Marks are versioned. A correction after publication **unpublishes** the assessment and sends it back through review; the earlier
  figure is kept for ever (the rows cannot be updated or deleted, by anyone).

### 3.8 Fees — records only

```http
POST /fees                 fees.record   { "student":"A-101","term":"Term 2","amount":12500,"due_on":"2026-10-31" }
GET  /fees?status=&cursor= fees.view
POST /fees/{FEE-…}/record  fees.record   { "as":"paid_offline_recorded"|"waived" }
```

`amount` is in rupees. Every response carries
`"collection": "Records only — the payment gateway is not connected, so no money moves in HOWDI."`
There is no state for an online payment, so a client cannot accidentally imply one.

### 3.9 Admissions — recorded by the office, decided by management

```http
POST /admissions                   admission.view    { "applicant_name":"…","class":"Class 6","guardian_name":"…","guardian_relation":"mother","guardian_contact":"98765 43210","note":"…" }
GET  /admissions?state=&cursor=    admission.view    → applications + counts by state
POST /admissions/{ADM-…}/decide    { "to": "<next state>" }   — admission.decide for offered / accepted / rejected / waitlisted / enrolled, admission.view for the rest
```

```
submitted → under_review → interview → offered → accepted → enrolled        (also: waitlisted, rejected, withdrawn)
```

`enrolled` needs `admission_no` and `section` (and `class`, default the class applied for); it creates the roster record and the
guardian link exactly as an import does and returns the guardian's one-time code once. The contact number is hashed on the way in
and never stored. A public self-service application page is not built: a non-member cannot yet see a school.

### 3.10 Student and guardian

```http
GET /me/today?date=            self.view      the signed-in student's own day
GET /me/children               child.view     the guardian's own children + their consent map
GET /me/children/{GRD-…}?date= child.view     one child's day, filtered by consent
```

Both return the same shape: `attendance` (today plus a month summary), `homework`, `results` (published only), `fees`, `notices`,
`subjects` — and `withheld`, naming any part left out because consent was not given. A guardian who withdraws `marks` stops seeing
`results` on the very next request.

---

## 4. What this API deliberately does not have

| Not here | Why |
|---|---|
| Online fee collection, payouts, refunds | the payment gateway is not integrated |
| SMS delivery of codes | live SMS is blocked; codes go in-app or on paper |
| Live classes, recording | API-LIVE-MEDIA-001 is blocked; minors' consent is a separate gate |
| A public "apply from a link" page | a non-member cannot yet see a school; the office records applications (§3.9) |
| A timetable with periods and times | only subject allocation exists; `period` is a number, and the client must not invent times |
| Any HOWDI-administrator route into a school's own data | HOWDI staff see the organisation and its audit trail, never a child's record |
| Custom domains, storefront themes, courier APIs | out of scope and separately gated |

## 5. Notes for the HOWDI Admin application (Codex Main)

* Organisation lifecycle stays exactly where it was: `/api/admin/v1/org/*`, contract 1.1, unchanged by this work. A school is an
  organisation with `kind: "school"`; the queue, record, transitions and audit endpoints work for it as they do for a store.
* A school can only be *activated* where the deployment sets `HOWDI_ORG_ACTIVE_KINDS=school`. Everywhere else the transition is
  refused with `422 KIND_NOT_AVAILABLE`, so no environment starts accepting schools by accident.
* The admin audit view shows school events (`school.*`) with their action and a structural subject only. There is no personal
  detail in the trail by design, so an administrator reading it never sees a child's name, number or marks.
* If the admin application needs anything from inside a school, it needs a new, separately reviewed route — please raise it on
  issue #1 rather than reading the tables.

## 6. Version history

| Version | Date | Change |
|---|---|---|
| 1.1 | 2026-10-20 | Admissions (§3.9): record, decide, enrol. |
| 1.0 | 2026-10-20 | First contract: structure, roster import, invitations, guardians and consent, attendance, homework, notices, results, fee records, student and guardian portals. |
