// HOWDI School & Learn OS — Functional User Journey Test Suite
// Verifies end-to-end interactive flows across Teacher, Student, Guardian, Attendance, Homework, Results, and Notices
import test from 'node:test';
import assert from 'node:assert/strict';
import { school, today, rupees, initials, MONEY_NOTE } from '../src/v8/zen/learn/schoolApi.js';

function createMockSchoolBackend() {
  const store = {
    space: 'demo-school-hyderabad',
    academicYear: '2026-27',
    classes: [
      {
        label: 'Class 8',
        sections: [
          { name: 'A', students: 30, class_teacher: '@kavitha_m' },
          { name: 'B', students: 28, class_teacher: '@ravi_kumar' }
        ]
      },
      {
        label: 'Class 9',
        sections: [
          { name: 'A', students: 32, class_teacher: '@ananya_s' }
        ]
      }
    ],
    students: [
      { admission_no: 'ADM-2026-001', name: 'Aarav Sharma', class: 'Class 8', section: 'A', status: 'active', guardian_handle: '@sanjay_sharma' },
      { admission_no: 'ADM-2026-002', name: 'Diya Patel', class: 'Class 8', section: 'A', status: 'active', guardian_handle: '@priya_patel' },
      { admission_no: 'ADM-2026-003', name: 'Rohan Verma', class: 'Class 8', section: 'A', status: 'active', guardian_handle: '@alok_verma' },
      { admission_no: 'ADM-2026-010', name: 'Ananya Sharma', class: 'Class 6', section: 'B', status: 'active', guardian_handle: '@sanjay_sharma' }
    ],
    attendanceRecords: {}, // key: "Class 8|A|2026-11-03" -> { "ADM-001": "present", ... }
    assessments: [
      { code: 'ASM-MAT-01', class: 'Class 8', section: 'A', subject: 'MATH', name: 'Midterm Algebra', max_marks: 50, state: 'draft' },
      { code: 'ASM-SCI-01', class: 'Class 8', section: 'A', subject: 'SCIENCE', name: 'Physics Unit 1', max_marks: 25, state: 'submitted' },
      { code: 'ASM-ENG-01', class: 'Class 8', section: 'A', subject: 'ENGLISH', name: 'Essay Writing', max_marks: 20, state: 'hod_approved' }
    ],
    marks: {
      'ASM-MAT-01': [
        { admission_no: 'ADM-2026-001', name: 'Aarav Sharma', score: 45 },
        { admission_no: 'ADM-2026-002', name: 'Diya Patel', score: 48 },
        { admission_no: 'ADM-2026-003', name: 'Rohan Verma', score: null } // absent
      ],
      'ASM-SCI-01': [
        { admission_no: 'ADM-2026-001', name: 'Aarav Sharma', score: 22 },
        { admission_no: 'ADM-2026-002', name: 'Diya Patel', score: 24 }
      ]
    },
    notices: [
      { id: 'NOT-1', title: 'Annual Sports Day Postponed', body: 'New date will be communicated shortly.', to: 'Whole school', audience: 'school', status: 'published', published_at: '2026-11-01T10:00:00+05:30' }
    ],
    homework: [
      { code: 'HW-MAT-08', class: 'Class 8', section: 'A', subject: 'MATH', subject_name: 'Mathematics', title: 'Quadratic Equations Exercise 4.2', details: 'Complete questions 1 to 8', due_on: '2026-11-05' }
    ],
    submissions: {}
  };

  const handler = async (path, opts = {}) => {
    const method = opts.method || 'GET';
    const body = opts.body;
    const url = new URL(`http://localhost${path}`);
    const pathname = url.pathname;
    const searchParams = url.searchParams;

    // Header validation
    const spaceHeader = opts.headers?.['X-HOWDI-Space'];
    if (pathname.startsWith('/api/v8/school') && !spaceHeader && !pathname.includes('/invites')) {
      throw { status: 400, message: 'Missing X-HOWDI-Space header', code: 'SPACE_REQUIRED' };
    }

    if (method === 'GET' && pathname === '/api/v8/school/overview') {
      const attSummary = { marked: 30, present: 28, percent: 93 };
      return {
        year: store.academicYear,
        students: store.students.length,
        students_active: store.students.filter(s => s.status === 'active').length,
        attendance_today: attSummary,
        fees: { open: 4 },
        results_waiting: store.assessments.filter(a => ['submitted', 'hod_approved'].includes(a.state)).length
      };
    }

    if (method === 'GET' && pathname === '/api/v8/school/classes') {
      return { year: store.academicYear, classes: store.classes };
    }

    if (method === 'GET' && pathname === '/api/v8/school/me/classes') {
      return { classes: [{ class: 'Class 8', section: 'A', role: 'class_teacher' }] };
    }

    if (method === 'GET' && pathname === '/api/v8/school/attendance') {
      const cls = searchParams.get('class');
      const sec = searchParams.get('section');
      const dt = searchParams.get('date') || today();
      const key = `${cls}|${sec}|${dt}`;
      const savedMarks = store.attendanceRecords[key] || {};
      const studentsList = store.students.filter(s => s.class === cls && s.section === sec);
      const studentStatuses = studentsList.map(s => ({
        admission_no: s.admission_no,
        name: s.name,
        status: savedMarks[s.admission_no] || null
      }));
      const markedCount = Object.keys(savedMarks).length;
      const presentCount = Object.values(savedMarks).filter(v => v === 'present').length;
      return {
        date: dt,
        summary: {
          marked: markedCount,
          present: presentCount,
          percent: markedCount > 0 ? Math.round((presentCount / markedCount) * 100) : 0
        },
        students: studentStatuses
      };
    }

    if (method === 'POST' && pathname === '/api/v8/school/attendance') {
      const { class: cls, section: sec, date: dt, marks } = body;
      const key = `${cls}|${sec}|${dt}`;
      if (!store.attendanceRecords[key]) store.attendanceRecords[key] = {};
      for (const m of marks) {
        store.attendanceRecords[key][m.student] = m.status;
      }
      return { ok: true, saved: marks.length };
    }

    // Assessments
    if (method === 'GET' && pathname === '/api/v8/school/assessments') {
      const stateFilter = searchParams.get('state');
      const filtered = stateFilter ? store.assessments.filter(a => a.state === stateFilter) : store.assessments;
      return { assessments: filtered };
    }

    if (method === 'GET' && pathname.startsWith('/api/v8/school/assessments/') && pathname.endsWith('/marks')) {
      const code = pathname.split('/')[5];
      const a = store.assessments.find(x => x.code === code);
      return { code, max_marks: a?.max_marks || 50, marks: store.marks[code] || [] };
    }

    if (method === 'POST' && pathname.startsWith('/api/v8/school/assessments/') && pathname.endsWith('/submit')) {
      const code = pathname.split('/')[5];
      const a = store.assessments.find(x => x.code === code);
      if (a) a.state = 'submitted';
      return { ok: true, state: 'submitted' };
    }

    if (method === 'POST' && pathname.startsWith('/api/v8/school/assessments/') && pathname.endsWith('/review')) {
      const code = pathname.split('/')[5];
      const a = store.assessments.find(x => x.code === code);
      const decision = body?.decision;
      if (decision === 'approve') a.state = 'hod_approved';
      else if (decision === 'return') a.state = 'returned';
      return { ok: true, state: a.state };
    }

    if (method === 'POST' && pathname.startsWith('/api/v8/school/assessments/') && pathname.endsWith('/approve')) {
      const code = pathname.split('/')[5];
      const a = store.assessments.find(x => x.code === code);
      if (a) a.state = 'principal_approved';
      return { ok: true, state: 'principal_approved' };
    }

    if (method === 'POST' && pathname.startsWith('/api/v8/school/assessments/') && pathname.endsWith('/publish')) {
      const code = pathname.split('/')[5];
      const a = store.assessments.find(x => x.code === code);
      if (a) a.state = 'published';
      return { ok: true, state: 'published' };
    }

    // Notices
    if (method === 'GET' && pathname === '/api/v8/school/notices') {
      return { notices: store.notices };
    }

    if (method === 'POST' && pathname === '/api/v8/school/notices') {
      const newNotice = {
        id: `NOT-${store.notices.length + 1}`,
        title: body.title,
        body: body.body,
        audience: body.audience,
        to: body.audience === 'school' ? 'Whole school' : body.audience === 'guardians' ? 'Guardians' : 'Staff',
        status: body.publish ? 'published' : 'draft',
        published_at: body.publish ? new Date().toISOString() : null
      };
      store.notices.push(newNotice);
      return { ok: true, notice: newNotice };
    }

    // Student view
    if (method === 'GET' && pathname === '/api/v8/school/me/today') {
      return {
        student: {
          name: 'Aarav Sharma',
          class: 'Class 8',
          section: 'A',
          admission_no: 'ADM-2026-001'
        },
        attendance: { today: 'present' },
        timetable: {
          weekday: 2,
          periods: [
            { period: 1, starts_at: '09:00', ends_at: '09:45', subject_name: 'Mathematics', room: 'R-12' },
            { period: 2, starts_at: '09:45', ends_at: '10:30', subject_name: 'Science', room: 'Lab 2' }
          ]
        },
        subjects: [
          { code: 'MATH', name: 'Mathematics' },
          { code: 'SCI', name: 'Science' }
        ],
        homework: store.homework,
        results: [
          { subject: 'Mathematics', name: 'Midterm Algebra', score: 45, max_marks: 50 }
        ]
      };
    }

    // Guardian view
    if (method === 'GET' && pathname === '/api/v8/school/me/children') {
      return {
        children: [
          { link: 'LNK-01', name: 'Aarav Sharma', class: 'Class 8', section: 'A', status: 'active' },
          { link: 'LNK-02', name: 'Ananya Sharma', class: 'Class 6', section: 'B', status: 'active' }
        ]
      };
    }

    if (method === 'GET' && pathname.startsWith('/api/v8/school/me/children/')) {
      const link = pathname.split('/')[6];
      const child = link === 'LNK-02'
        ? { name: 'Ananya Sharma', class: 'Class 6', section: 'B' }
        : { name: 'Aarav Sharma', class: 'Class 8', section: 'A' };
      return {
        child,
        date: today(),
        attendance: { today: 'present', month: { percent: 96 } },
        homework: store.homework,
        results: [{ subject: 'Mathematics', name: 'Unit Test 1', score: 48, max_marks: 50 }],
        notices: store.notices.filter(n => n.status === 'published'),
        fees: {
          items: [
            { code: 'FEE-T2', term: 'Term 2 Tuition', amount: 14500, status: 'issued', due_on: '2026-11-20' }
          ]
        }
      };
    }

    // Homework submission (STU002)
    if (method === 'POST' && pathname.startsWith('/api/v8/school/homework/') && pathname.endsWith('/submit')) {
      const code = pathname.split('/')[5];
      store.submissions[code] = { body: body.body, submitted_at: new Date().toISOString(), late: false };
      return { ok: true, late: false, submitted: true };
    }

    throw { status: 404, message: `Route ${method} ${pathname} not found`, code: 'NOT_FOUND' };
  };

  return { store, handler };
}

test('Teacher Journey — Class Attendance Roll Marking & Summary Updates (SC02)', async () => {
  const { store, handler } = createMockSchoolBackend();
  const ctx = { api: handler };
  const client = school(ctx, store.space);

  // 1. Teacher loads their assigned classes
  const myClasses = await client.myClasses();
  assert.equal(myClasses.classes.length, 1);
  const activeClass = myClasses.classes[0];
  assert.equal(activeClass.class, 'Class 8');
  assert.equal(activeClass.section, 'A');

  // 2. Fetch initial attendance sheet for today
  const initialRoll = await client.attendance({ class: activeClass.class, section: activeClass.section, date: today() });
  assert.equal(initialRoll.summary.marked, 0);
  assert.equal(initialRoll.students.length, 3);

  // 3. Teacher marks attendance (2 Present, 1 Absent)
  const attendancePayload = {
    class: activeClass.class,
    section: activeClass.section,
    date: today(),
    marks: [
      { student: 'ADM-2026-001', status: 'present' },
      { student: 'ADM-2026-002', status: 'present' },
      { student: 'ADM-2026-003', status: 'absent' }
    ]
  };
  const saveResult = await client.markAttendance(attendancePayload);
  assert.equal(saveResult.ok, true);
  assert.equal(saveResult.saved, 3);

  // 4. Reload roll and assert recalculated summary
  const updatedRoll = await client.attendance({ class: activeClass.class, section: activeClass.section, date: today() });
  assert.equal(updatedRoll.summary.marked, 3);
  assert.equal(updatedRoll.summary.present, 2);
  assert.equal(updatedRoll.summary.percent, 67); // 2 of 3 is 67%
  assert.equal(updatedRoll.students.find(s => s.admission_no === 'ADM-2026-001').status, 'present');
  assert.equal(updatedRoll.students.find(s => s.admission_no === 'ADM-2026-003').status, 'absent');
});

test('Teacher & Authority Lifecycle — Results Submission, Review, Approval and Publishing (SC03)', async () => {
  const { store, handler } = createMockSchoolBackend();
  const ctx = { api: handler };
  const client = school(ctx, store.space);

  const targetCode = 'ASM-MAT-01';

  // 1. Initial assessment status is draft
  let list = await client.assessments();
  let asm = list.assessments.find(a => a.code === targetCode);
  assert.equal(asm.state, 'draft');

  // 2. Teacher reads marks sheet
  const marksSheet = await client.marks(targetCode);
  assert.equal(marksSheet.marks.length, 3);
  assert.equal(marksSheet.max_marks, 50);

  // 3. Teacher submits for review
  const submitRes = await client.submitMarks(targetCode);
  assert.equal(submitRes.state, 'submitted');

  // 4. HOD reviews and approves
  const hodRes = await client.reviewMarks(targetCode, 'approve');
  assert.equal(hodRes.state, 'hod_approved');

  // 5. Principal gives final institutional approval
  const princRes = await client.approveMarks(targetCode);
  assert.equal(princRes.state, 'principal_approved');

  // 6. Assessment is published to families
  const pubRes = await client.publishMarks(targetCode);
  assert.equal(pubRes.state, 'published');

  // Verify updated list reflects published state
  list = await client.assessments();
  asm = list.assessments.find(a => a.code === targetCode);
  assert.equal(asm.state, 'published');
});

test('School Staff — School Notices Draft and Publishing Flow (SC04)', async () => {
  const { store, handler } = createMockSchoolBackend();
  const ctx = { api: handler };
  const client = school(ctx, store.space);

  // 1. Read existing notices
  const init = await client.notices();
  assert.equal(init.notices.length, 1);

  // 2. Draft a new notice for guardians
  const draftRes = await client.createNotice({
    title: 'Parent-Teacher Meeting Schedule',
    body: 'PTM for grades 6 to 10 will be held on Nov 15.',
    audience: 'guardians',
    publish: false
  });
  assert.equal(draftRes.ok, true);
  assert.equal(draftRes.notice.status, 'draft');
  assert.equal(draftRes.notice.to, 'Guardians');

  // 3. Publish an urgent school-wide notice
  const pubRes = await client.createNotice({
    title: 'School Closed on Friday for Founder Day',
    body: 'All academic sessions are suspended on Friday.',
    audience: 'school',
    publish: true
  });
  assert.equal(pubRes.ok, true);
  assert.equal(pubRes.notice.status, 'published');
  assert.ok(pubRes.notice.published_at);

  const updatedNotices = await client.notices();
  assert.equal(updatedNotices.notices.length, 3);
});

test('Student Journey — Today Schedule, Checklist, and Assignment Submission (CA08 & STU002)', async () => {
  const { store, handler } = createMockSchoolBackend();
  const ctx = { api: handler };
  const client = school(ctx, store.space);

  // 1. Student opens My School Today
  const todayView = await client.myToday();
  assert.equal(todayView.student.name, 'Aarav Sharma');
  assert.equal(todayView.attendance.today, 'present');
  assert.equal(todayView.timetable.periods.length, 2);
  assert.equal(todayView.timetable.periods[0].subject_name, 'Mathematics');
  assert.equal(todayView.homework.length, 1);

  // 2. Student completes an assignment and submits (STU002)
  const hwCode = todayView.homework[0].code;
  const submitRes = await client.submitHomework(hwCode, {
    body: 'x = (-b ± √(b² - 4ac)) / (2a). Solved all 8 quadratic equation problems.'
  });
  assert.equal(submitRes.ok, true);
  assert.equal(submitRes.submitted, true);
  assert.equal(submitRes.late, false);
  assert.ok(store.submissions[hwCode]);
});

test('Guardian Journey — Multi-Child Switcher, Attendance, Report Card, and Fee Records (CA07)', async () => {
  const { store, handler } = createMockSchoolBackend();
  const ctx = { api: handler };
  const client = school(ctx, store.space);

  // 1. Guardian queries their children
  const kids = await client.myChildren();
  assert.equal(kids.children.length, 2);
  assert.equal(kids.children[0].name, 'Aarav Sharma');
  assert.equal(kids.children[1].name, 'Ananya Sharma');

  // 2. Inspect first child's day
  const child1Day = await client.child(kids.children[0].link);
  assert.equal(child1Day.child.name, 'Aarav Sharma');
  assert.equal(child1Day.attendance.today, 'present');
  assert.equal(child1Day.attendance.month.percent, 96);
  assert.equal(child1Day.results[0].score, 48);

  // 3. Inspect fee record and verify non-payment invariant
  const feeItem = child1Day.fees.items[0];
  assert.equal(feeItem.code, 'FEE-T2');
  assert.equal(feeItem.status, 'issued');
  assert.equal(rupees(feeItem.amount), '₹14,500');

  // Must carry records-only requirement with no online transaction
  assert.ok(MONEY_NOTE.toLowerCase().includes('records only'));
  assert.ok(MONEY_NOTE.toLowerCase().includes('payment'));

  // 4. Switch to second child
  const child2Day = await client.child(kids.children[1].link);
  assert.equal(child2Day.child.name, 'Ananya Sharma');
  assert.equal(child2Day.child.class, 'Class 6');
});
