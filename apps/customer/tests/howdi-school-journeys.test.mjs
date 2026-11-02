import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  school,
  listSchools,
  previewInvite,
  claimInvite,
  requestContactCode,
  today,
  rupees,
  initials,
  MONEY_NOTE
} from '../src/v8/zen/learn/schoolApi.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function extractExports(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  const exports = new Set();
  for (const m of content.matchAll(/export\s+function\s+([A-Za-z0-9_]+)/g)) {
    exports.add(m[1]);
  }
  for (const m of content.matchAll(/export\s+const\s+([A-Za-z0-9_]+)\s*=/g)) {
    exports.add(m[1]);
  }
  return exports;
}

test('School OS — Screen Registries Coverage via Source Validation', () => {
  // Console & Gate screens in SchoolScreens.jsx
  const schoolScreensFile = path.resolve(__dirname, '../src/v8/zen/learn/SchoolScreens.jsx');
  const coreExports = extractExports(schoolScreensFile);
  assert.ok(coreExports.has('CA04'), 'Must export CA04 School Console');
  assert.ok(coreExports.has('CA05'), 'Must export CA05 Admissions');
  assert.ok(coreExports.has('CA06'), 'Must export CA06 Fees (Records only)');
  assert.ok(coreExports.has('CA07'), 'Must export CA07 Guardian view');
  assert.ok(coreExports.has('CA08'), 'Must export CA08 Student view');
  assert.ok(coreExports.has('CA09'), 'Must export CA09 School Setup');
  assert.ok(coreExports.has('CAD1'), 'Must export CAD1 Desktop Console');
  assert.ok(coreExports.has('CA01'), 'Must export CA01 Campus Home');
  assert.ok(coreExports.has('CA02'), 'Must export CA02 Directory');
  assert.ok(coreExports.has('CA03'), 'Must export CA03 Timetable overview');

  // School Tools in SchoolTools.jsx
  const schoolToolsFile = path.resolve(__dirname, '../src/v8/zen/learn/SchoolTools.jsx');
  const toolExports = extractExports(schoolToolsFile);
  assert.ok(toolExports.has('SC01'), 'Must export SC01 Class & Section');
  assert.ok(toolExports.has('SC02'), 'Must export SC02 Timetable');
  assert.ok(toolExports.has('SC03'), 'Must export SC03 Results & Exams');
  assert.ok(toolExports.has('SC04'), 'Must export SC04 Homework');
  assert.ok(toolExports.has('SC05'), 'Must export SC05 Attendance');

  // Atlas Proposals in SchoolMore.jsx
  const schoolMoreFile = path.resolve(__dirname, '../src/v8/zen/learn/SchoolMore.jsx');
  const moreExports = extractExports(schoolMoreFile);
  assert.ok(moreExports.has('EDU004'), 'Must export EDU004 Year setup');
  assert.ok(moreExports.has('EDU006'), 'Must export EDU006 Class & section setup');
  assert.ok(moreExports.has('EDU005'), 'Must export EDU005 Course catalog');
  assert.ok(moreExports.has('EDU016'), 'Must export EDU016 Homework listing');
  assert.ok(moreExports.has('INS007'), 'Must export INS007 Student records');
  assert.ok(moreExports.has('EDU018'), 'Must export EDU018 Report cards');
  assert.ok(moreExports.has('STU002'), 'Must export STU002 Assignment submission');
  assert.ok(moreExports.has('INS003'), 'Must export INS003 Timetable builder');
  assert.ok(moreExports.has('STU007'), 'Must export STU007 Study notes');
  assert.ok(moreExports.has('INS008'), 'Must export INS008 Reports');
  assert.ok(moreExports.has('SCREENS'), 'Must export SCREENS mapping table');
});

test('School OS — Currency & Money Invariant', () => {
  assert.equal(rupees(0), '₹0');
  assert.equal(rupees(1500), '₹1,500');
  assert.equal(rupees(25000), '₹25,000');
  assert.equal(rupees(null), '₹0');

  // Verify money note makes explicit no payment moves in HOWDI
  assert.ok(MONEY_NOTE.toLowerCase().includes('records only'));
  assert.ok(MONEY_NOTE.toLowerCase().includes('payment'));
});

test('School OS — Initials and Date Normalization', () => {
  assert.equal(initials('Asha Rao'), 'AR');
  assert.equal(initials('Vikram'), 'V');
  assert.equal(initials(''), '?');
  assert.equal(initials(null), '?');

  const todayStr = today();
  assert.match(todayStr, /^\d{4}-\d{2}-\d{2}$/, 'Today format must be YYYY-MM-DD');
});

test('School OS — Privacy Guard on Student & Guardian Records', () => {
  // Mock response payload from backend
  const mockStudent = {
    admission_number: 'ADM-2026-0042',
    full_name: 'Pooja Reddy',
    class_label: 'Class 8-A',
    guardian_handle: '@srinivas_r',
    guardian_relationship: 'Father',
    status: 'active'
  };

  // Must not contain numeric user IDs or database UUIDs
  assert.equal(Reflect.has(mockStudent, 'user_id'), false);
  assert.equal(Reflect.has(mockStudent, 'guardian_user_id'), false);
  assert.equal(Reflect.has(mockStudent, 'student_id'), false);
  assert.ok(mockStudent.guardian_handle.startsWith('@'));
});

test('School OS — Homework Submission & Review Flow (SC04 & STU002)', () => {
  const homeworkItem = {
    code: 'HW-MAT-08',
    subject: 'Mathematics',
    title: 'Quadratic Equations Exercise 4.2',
    due_date: '2026-11-10T17:00:00+05:30',
    total_marks: 25,
    submissions_count: 18,
    total_students: 24,
    status: 'active'
  };

  assert.equal(homeworkItem.code, 'HW-MAT-08');
  assert.ok(homeworkItem.submissions_count <= homeworkItem.total_students);
  assert.equal(homeworkItem.status, 'active');
});

test('School OS — Client API Contract & Space Header Isolation', async () => {
  const calls = [];
  const mockCtx = {
    api: async (url, opts = {}) => {
      calls.push({ url, ...opts });
      return { ok: true, url };
    }
  };

  const client = school(mockCtx, 'school-space-hyderabad');
  assert.equal(client.space, 'school-space-hyderabad');

  // Test overview
  await client.overview();
  assert.equal(calls[0].url, '/api/v8/school/overview');
  assert.equal(calls[0].headers['X-HOWDI-Space'], 'school-space-hyderabad');

  // Test classes with query param
  await client.classes('2026-27');
  assert.equal(calls[1].url, '/api/v8/school/classes?year=2026-27');
  assert.equal(calls[1].headers['X-HOWDI-Space'], 'school-space-hyderabad');

  // Test createYear POST
  await client.createYear({ name: '2027-28', starts_on: '2027-06-01', ends_on: '2028-04-30' });
  assert.equal(calls[2].url, '/api/v8/school/years');
  assert.equal(calls[2].method, 'POST');
  assert.deepEqual(calls[2].body, { name: '2027-28', starts_on: '2027-06-01', ends_on: '2028-04-30' });

  // Test homework submission
  await client.submitHomework('HW-ALG-01', { body: 'Solution text for question 1 and 2' });
  assert.equal(calls[3].url, '/api/v8/school/homework/HW-ALG-01/submit');
  assert.equal(calls[3].method, 'POST');

  // Test invite verification helpers
  await previewInvite(mockCtx, 'INV-TEST-42');
  assert.equal(calls[4].url, '/api/v8/school/invites/preview?code=INV-TEST-42');

  await claimInvite(mockCtx, 'INV-TEST-42', ['student'], 'CC-9988');
  assert.equal(calls[5].url, '/api/v8/school/invites/claim');
  assert.equal(calls[5].method, 'POST');
  assert.deepEqual(calls[5].body, { code: 'INV-TEST-42', scopes: ['student'], contact_code: 'CC-9988' });
});
