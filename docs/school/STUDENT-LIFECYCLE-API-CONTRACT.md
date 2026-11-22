# School student lifecycle API contract

`POST /api/v8/school/students/:admission/lifecycle` is an authenticated, selected-School operation. It reuses the current student row, active school `student` membership and append-only organisation audit log; it adds no table or migration.

Required permissions: `admission.decide` and `school.structure`. Role labels alone do not authorize the operation. Teachers without both explicit capabilities are denied.

Request body:

```json
{
  "action": "promote | transfer | leave",
  "expected_section": "2025-26/4/A",
  "target_year": "2026-27",
  "target_class": "5",
  "target_section": "B",
  "reason_code": "year_completed | section_change | school_transfer | withdrawal | other"
}
```

Promotion is allowed only from a closed source year to a different active year. Section transfer is limited to a different section in the same active academic year. `leave` does not accept a target and marks the student record `left`; when linked to a student account, it also ends only the `student` membership in the selected school, preserving the Customer identity and other organisation memberships.

Every mutation locks the tenant-scoped student record and compares `expected_section` with the current year/class/section before writing. Stale or duplicate transitions return `409 SOURCE_SECTION_CHANGED`, `409 LIFECYCLE_STATE_CHANGED`, or `409 STUDENT_NOT_ACTIVE`. Missing linked student membership blocks a leave operation before the student row is changed. Successful mutations append `school.student_promoted`, `school.student_transferred`, or `school.student_left` to the existing audit chain, with the student referenced through the school's opaque audit hash and no free-text note persisted.

Response contains only the school admission number, current status, and destination section display values. Internal student, user, section and tenant IDs are not returned. No guardian link is deleted or consent changed; existing guardian read scopes continue to govern retained historical records.

No database changes were executed. Runtime validation and role/ACL verification remain part of the existing isolated PostgreSQL acceptance gate.
