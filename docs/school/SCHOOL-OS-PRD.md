# HOWDI School OS — product requirements and build plan

Status: **DRAFT — BUILD IN PROGRESS.** Written by Claude (Sonnet 5.5) under the founder's delegation of 2026-10-16 23:01 and 23:07 IST
("take your own decision wherever the tracker needs founder approval"). Decisions taken under that delegation are listed in
`docs/school/DECISIONS.md` and are reversible: each one names what would change if the founder rules differently.

This document is written for three readers:

* **the founder** — what a school will be able to do, what is deliberately switched off, and what still needs a decision from him;
* **a tester** — what to try, what must work, and what is honestly labelled "Preview" because it is not connected;
* **an engineer (Codex Main or a future teammate)** — what is built, where it lives, and what the contracts are.

---

## 1. What a school gets

A school is an **organisation (tenant)** inside the one HOWDI app and the one HOWDI backend. It is not a separate product, a separate
login or a separate database. A person keeps their single HOWDI account and simply holds a **membership** in the school.

The pilot school module covers the daily cycle of a small or mid-size Indian school:

| Area | What a school can do | Who |
|---|---|---|
| Set-up | Apply, be verified by HOWDI, then set up academic year, classes, sections, subjects | Correspondent / Principal |
| People | Import staff and students from a list, invite them, activate them, end memberships | School Admin |
| Guardians | Link a guardian to a student, record consent per scope, withdraw it | School Admin + the guardian |
| Daily | Mark attendance, set homework, publish notices | Teacher, Class teacher |
| Results | Enter marks → HOD review → Principal approval → publish | Teacher → HOD → Principal |
| Money | Record a fee as issued / paid offline / waived | Accountant (records only — see §6) |
| Student | See today's classes, homework, attendance, notices, results | Student |
| Guardian | See their own child's attendance, homework, notices, results, fee record | Guardian |

### Student-portal sizing

The founder asked specifically for 100 / 500 / 1000-student schools. The module is built so the **same screens** serve all three; only
the data volume differs. What changes by size:

| School size | Classes × sections | Staff | Daily attendance rows | Design consequence |
|---|---|---|---|---|
| ~100 students | 5–10 | ~10 | ~100/day, ~20k/year | Everything loads in one page; no paging needed |
| ~500 students | 15–25 | ~35 | ~500/day, ~100k/year | Lists page at 50; roster import runs in batches |
| ~1000 students | 30–40 | ~70 | ~1000/day, ~200k/year | Same, plus the console summarises by class rather than listing students |

Every list endpoint is paged (cursor, 50 per page) from the start, and attendance is written per class-period, never per school, so the
largest single write is one section (~45 rows). No screen is designed around "the whole school fits on one page".

---

## 2. Roles and permissions

Organisation roles live **only** in the school's membership record. They never appear in the person's own My Roles, and they never grant
anything outside that school (AGENTS.md: "Internal staff roles must never appear in customer My Roles").

Role bundles for `tenant_kind = 'school'`:

| Bundle | Meant for | Capabilities |
|---|---|---|
| `owner` (shown as **Correspondent**) | Owner / management | everything below, plus `members.manage`, `school.structure`, `audit.view` |
| `principal` | Principal | `members.view`, `school.structure`, `attendance.view`, `homework.view`, `notice.publish`, `marks.approve`, `marks.publish`, `fees.view`, `admission.decide`, `audit.view` |
| `school_admin` | Office / admin staff | `members.view`, `members.manage`, `roster.import`, `school.structure`, `attendance.view`, `notice.publish`, `guardian.link`, `admission.view` |
| `hod` | Head of department | `members.view`, `attendance.view`, `attendance.mark`, `homework.manage`, `marks.enter`, `marks.review` |
| `teacher` | Teaching staff | `attendance.mark`, `attendance.view`, `homework.manage`, `marks.enter`, `notice.draft` |
| `accountant` | Accounts | `fees.view`, `fees.record` |
| `guardian` | Parent / guardian | `child.view` (scoped by an active guardian link and its consent scopes) |
| `student` | Student | `self.view` |

Rules that the server enforces, not the UI:

1. **Capability, not role name.** Every write checks a capability, resolved from the membership on each request.
2. **Relationship check for child data.** A teacher may only read a student's record when they teach that student's class or subject.
   A guardian may only read their own linked child, and only the scopes consented to.
3. **Two people for results.** `marks.enter` cannot publish. Publishing needs `marks.review` (HOD) then `marks.approve` + `marks.publish`
   (Principal). A single account holding several bundles still needs two *distinct* people — the reviewer and the approver may not be the
   same user id as the person who entered the marks.
4. **Students and guardians can never manage anything.** They have read capabilities only.

---

## 3. Students, guardians and consent

This is the part that carries legal weight, so it is the strictest part of the build.

* A student has their **own** HOWDI account (phone + OTP). The school never creates, edits or deletes a person's account; it only creates
  a membership.
* **A student membership cannot be activated by the school alone.** It needs a verified guardian link first: the school proposes the link
  from the roster, the guardian claims it with their own OTP, and only then can the student activate. (Decision DS-04.)
* Consent is recorded **per scope** (`attendance`, `homework`, `marks`, `fees`, `messaging`) with a timestamp, the consent text version and
  the method. It can be withdrawn by the guardian at any time; withdrawal immediately stops the guardian's visibility of that scope.
* **No shared or default passwords, ever.** Invitations are single-use tokens; only a hash is stored; they expire in 7 days. Delivery is
  in-app for people who already use HOWDI, and a **printed one-time code** handed over by the school otherwise (live SMS is blocked).
* A student in a school Space has **no public profile**, cannot be messaged by strangers, is not discoverable, and the default dock
  **hides Shop, Move and Work**, with a plain-language reason shown to the student and the guardian. (Decision DS-06, founder decision D6.)
* No behavioural tracking, no advertising, no Spark memory for a minor in school context.

**Gate:** none of this may be used with real students until counsel has reviewed guardian consent and retention under India's DPDP Act
(founder decision D4). Until then the module is for fictional data only, and no real institution's name is used anywhere.

---

## 4. Architecture

> Principle: **extend the one API, do not fork it.** No new service, no Prisma, no Express.

The school module sits on the **Organisation OS** core that already exists and is now imported into this repository
(`backend/org/*`, `backend/migrations/0001–0003`, from the Slice 0 branch, verified by its own 71-test suite):

```
one HOWDI account  ──┬── personal data (wallet, messages, orders)        ← never joined to org data
                     └── membership in a tenant ── role bundle ── capabilities
                                      │
                               howdi_org schema (own Postgres schema, own restricted login role)
                                      ├── tenants, memberships, role bundles, capabilities, audit (Slice 0 — unchanged)
                                      └── school tables (migration 0004+, this module)
```

Isolation is enforced **twice**, exactly as the Slice 0 core does it:

1. every school table carries `tenant_id`, and every query runs through the scoped helper that refuses to run without a tenant context;
2. **Postgres row-level security** compares `tenant_id` against a per-transaction setting the server sets after verifying membership.
   The application connects as `howdi_app`, which is not the owner, not SUPERUSER and not BYPASSRLS — so a forgotten `WHERE` returns
   nothing instead of another school's rows.

Every change to a school record writes a **hash-chained audit event** (tamper-evident: each event carries the hash of the previous one),
using the same `appendAudit` the organisation core uses.

### Where the code lives

| Path | What |
|---|---|
| `backend/org/*` | Organisation core — imported unchanged from Slice 0 |
| `backend/migrations/0004_school_core.up.sql` | School tables, bundles and capabilities |
| `backend/school/school-*.cjs` | School services and routes (`/api/v8/school/*`) |
| `backend/tests/school-pg/` | Disposable-PostgreSQL acceptance suite |
| `backend/tests/school-pg/harness/pg-up.sh` | Disposable PostgreSQL 16 for tests and tester demos |
| `apps/customer/src/v8/zen/learn/School*.jsx` | Zen V2 school screens |
| `docs/school/API-CONTRACT.md` | The contract Codex Main's admin app and any other client build against |

---

## 5. Screens

Approved Zen V2 frames exist for: **CA04** school console, **CA05** admissions, **CA06** fees, **CA07** guardian, **CA08** student,
**CA09** onboarding, **CAD1** desktop console, plus **CA01–CA03** (campus/college and faculty attendance).

Screens with no approved frame are built **Zen V2 consistent** and labelled, in the screen itself and in the tracker:

> **ZEN V2 CONSISTENT — NEW PROPOSAL / FOUNDER VISUAL APPROVAL PENDING**

New proposals needed for the end-to-end school flow: roster import and review, classes and sections, staff list, attendance marking,
homework, the marks workflow (enter → review → approve → publish), notices, guardian link and consent, and the student portal widgets.

Until a screen's backend exists it keeps its honest **Preview** banner. A screen is only allowed to drop the Preview banner when its
endpoints are live and its tests pass.

---

## 6. What is deliberately switched off

| Area | State | Why |
|---|---|---|
| Fee collection, payouts, refunds | **Records only**, every money surface labelled Preview | HPay / payment gateway is not integrated; founder's standing instruction |
| Live classes and recording | Out of scope | API-LIVE-MEDIA-001 blocked; minors' consent is a separate gate |
| Live SMS for invites and OTP | Out of scope | SMS delivery is blocked; invites go in-app or on printed codes |
| Custom school domains | Out of scope | ORG-003 / NG51 frozen; no DNS or TLS deployed |
| Courier / transport APIs | Out of scope | Not approved |
| Faculty attendance APIs | Out of scope | ADM-BUILD-010 "blocked by security" |
| Public discovery of schools | Out of scope | Minors; invited organisations only |
| Real-institution sample data | Never | LOCK-007; every example in this module is fictional |

---

## 7. Build order

1. **S1 Foundation** — migration `0004_school_core`, school role bundles and capabilities, scoped service layer, audit actions. ✅
2. **S2 Structure** — academic year, classes, sections, subjects, class-teacher and subject-teacher assignment.
3. **S3 People** — roster import (upload → validate → fix → approve → invite), invitations, activation, guardian links and consent.
4. **S4 Daily** — attendance, homework, notices.
5. **S5 Results** — marks enter → review → approve → publish, with corrections kept as new versions.
6. **S6 Money (records only)** — fee issue, paid-offline, waived; Preview label everywhere.
7. **S7 Admissions** — public application → review → decision → enrol.
8. **S8 Frontend** — make CA04–CA09/CAD1 live, add the new Zen V2 proposals, student and guardian portals.
9. **S9 Launch-readiness pack** — feature matrix, API register, test evidence, open items, go-live checklist.

Each step ships with its own tests on a disposable PostgreSQL and its own tracker row. No step is reported as PASS on mocks alone.

---

## 8. Open items for the founder

These are listed again, with their effect, in `docs/school/DECISIONS.md` and in the launch-readiness pack:

1. **Counsel review** of guardian consent, minors' data and retention under the DPDP Act — required before any real student is onboarded.
2. **Visual approval** of the new Zen V2 proposals listed in §5.
3. **Hosting** for a pilot (none is purchased; nothing has been spent).
4. **Pilot school** — one invited school, fictional data until consent is in place.
5. **Second reviewer** for the isolation layer (a security review by someone other than the builder).
6. The 22 existing-screen conflicts from the earlier reconciliation (for example G07 letting a person self-add Student or Guardian —
   this module does **not** allow that, which resolves the conflict in the safe direction).
