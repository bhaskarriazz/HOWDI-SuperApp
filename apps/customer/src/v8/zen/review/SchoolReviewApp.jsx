import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';

// Zen V2 stylesheets
import '../zen-kit.css';
import '../zen-glow.css';
import '../learn/zen-learn.css';
import '../home/home.css';
import '../zr/zr.css';

// Approved React components
import { CA07, CA08 } from '../learn/SchoolScreens.jsx';
import { SC02, SC03, SC04 } from '../learn/SchoolTools.jsx';
import { STU002 } from '../learn/SchoolMore.jsx';
import { CONNECT_EVENTS } from '../home/extra/connectEvents.jsx';
import { SPT001, SPT004, SPT005 } from '../home/extra/sports.jsx';

export default function SchoolReviewApp() {
  const [persona, setPersona] = useState('teacher'); // teacher | student | guardian | events | sports | unauth | error_case
  const [activeScreen, setActiveScreen] = useState('SC02');
  const [screenHistory, setScreenHistory] = useState([]);
  
  // In-memory backend reactive database with refs for immediate sync reads
  const attendanceRollRef = useRef({
    'ADM-2026-001': 'present',
    'ADM-2026-002': 'present',
    'ADM-2026-003': null
  });
  const [attendanceRoll, setAttendanceRoll] = useState(attendanceRollRef.current);

  const noticesListRef = useRef([
    { id: 'NOT-1', title: 'Annual Sports Day Postponed', body: 'New date announced soon.', to: 'Whole school', status: 'published', published_at: '2026-11-01T10:00:00+05:30' }
  ]);
  const [noticesList, setNoticesList] = useState(noticesListRef.current);

  const assessmentsListRef = useRef([
    { code: 'ASM-MAT-01', class: 'Class 8', section: 'A', subject: 'MATH', name: 'Midterm Algebra', max_marks: 50, state: 'draft' },
    { code: 'ASM-SCI-01', class: 'Class 8', section: 'A', subject: 'SCIENCE', name: 'Physics Unit 1', max_marks: 25, state: 'submitted' }
  ]);
  const [assessmentsList, setAssessmentsList] = useState(assessmentsListRef.current);

  const eventsListRef = useRef([
    {
      code: 'EVT-FARM01',
      title: 'Medak Rural Organic Farming Exchange',
      organisation: 'Telangana Agri Collective',
      starts_at: '2026-11-15T09:00:00+05:30',
      ends_at: '2026-11-15T17:00:00+05:30',
      venue: 'Medak Farmers Hall',
      details: 'Community seeds sharing and natural pest control techniques.',
      capacity: 100,
      going: 42,
      visibility: 'code',
      my_status: 'none'
    }
  ]);
  const [eventsList, setEventsList] = useState(eventsListRef.current);

  const sportsProfileRef = useRef(null);
  const [sportsProfile, setSportsProfile] = useState(null);

  // Set default screen when persona changes
  useEffect(() => {
    if (persona === 'teacher') setActiveScreen('SC02');
    else if (persona === 'student') setActiveScreen('CA08');
    else if (persona === 'guardian') setActiveScreen('CA07');
    else if (persona === 'events') setActiveScreen('EVT001');
    else if (persona === 'sports') setActiveScreen('SPT001');
  }, [persona]);

  // Construct mock user for persona
  const user = useMemo(() => {
    if (persona === 'unauth') return null;
    if (persona === 'teacher') return { full_name: 'Kavitha M', handle: '@kavitha_m', role: 'teacher' };
    if (persona === 'student') return { full_name: 'Aarav Sharma', handle: '@aarav_s', role: 'student' };
    if (persona === 'guardian') return { full_name: 'Sanjay Sharma', handle: '@sanjay_sharma', role: 'guardian' };
    if (persona === 'events') return { full_name: 'Kavitha M', handle: '@kavitha_m', role: 'member' };
    if (persona === 'sports') return { full_name: 'Arjun K', handle: '@arjun_k', role: 'player' };
    return { full_name: 'Demo User', handle: '@demo_user', role: 'member' };
  }, [persona]);

  // Mock API context
  const api = useCallback(async (path, opts = {}) => {
    const method = opts.method || 'GET';
    const body = opts.body;
    const url = new URL(`http://localhost${path}`);
    const pathname = url.pathname;
    const searchParams = url.searchParams;

    // Simulate network latency (brief)
    await new Promise((r) => setTimeout(r, 10));

    if (persona === 'error_case') {
      throw { status: 503, message: 'School service temporarily unavailable (Simulation)', code: 'ORG_NOT_READY' };
    }

    // Organization spaces (schools)
    if (pathname === '/api/v8/org/spaces') {
      return {
        spaces: [
          {
            kind: 'school',
            code: 'demo-school-space',
            name: 'Hyderabad Model School',
            role_label: persona === 'teacher' ? 'Class Teacher (8-A)' : persona === 'guardian' ? 'Guardian' : 'Student'
          }
        ]
      };
    }

    // Teacher Classes
    if (pathname === '/api/v8/school/me/classes') {
      return {
        classes: [
          { class: 'Class 8', section: 'A', role: 'class_teacher' },
          { class: 'Class 9', section: 'B', role: 'subject_teacher' }
        ]
      };
    }

    // School Classes Overview
    if (pathname === '/api/v8/school/classes') {
      return {
        year: '2026-27',
        classes: [
          { label: 'Class 8', sections: [{ name: 'A', students: 30 }, { name: 'B', students: 28 }] }
        ]
      };
    }

    // Attendance GET
    if (method === 'GET' && pathname === '/api/v8/school/attendance') {
      const cls = searchParams.get('class') || 'Class 8';
      const sec = searchParams.get('section') || 'A';
      const dt = searchParams.get('date') || '2026-11-03';
      const rollState = attendanceRollRef.current;
      const studentsList = [
        { admission_no: 'ADM-2026-001', name: 'Aarav Sharma', status: rollState['ADM-2026-001'] },
        { admission_no: 'ADM-2026-002', name: 'Diya Patel', status: rollState['ADM-2026-002'] },
        { admission_no: 'ADM-2026-003', name: 'Rohan Verma', status: rollState['ADM-2026-003'] }
      ];
      const markedCount = studentsList.filter((s) => s.status !== null).length;
      const presentCount = studentsList.filter((s) => s.status === 'present').length;
      return {
        date: dt,
        summary: {
          marked: markedCount,
          present: presentCount,
          percent: markedCount > 0 ? Math.round((presentCount / markedCount) * 100) : 0
        },
        students: studentsList
      };
    }

    // Attendance POST
    if (method === 'POST' && pathname === '/api/v8/school/attendance') {
      const marks = body?.marks || [];
      for (const m of marks) {
        attendanceRollRef.current[m.student] = m.status;
      }
      setAttendanceRoll({ ...attendanceRollRef.current });
      return { ok: true, saved: marks.length };
    }

    // Assessments
    if (method === 'GET' && pathname === '/api/v8/school/assessments') {
      const st = searchParams.get('state');
      const filtered = st && st !== 'all' ? assessmentsListRef.current.filter((a) => a.state === st) : assessmentsListRef.current;
      return { assessments: filtered };
    }

    if (method === 'GET' && pathname.includes('/assessments/') && pathname.endsWith('/marks')) {
      return {
        code: 'ASM-MAT-01',
        max_marks: 50,
        marks: [
          { admission_no: 'ADM-2026-001', name: 'Aarav Sharma', score: 45 },
          { admission_no: 'ADM-2026-002', name: 'Diya Patel', score: 48 },
          { admission_no: 'ADM-2026-003', name: 'Rohan Verma', score: null }
        ]
      };
    }

    if (method === 'POST' && pathname.includes('/assessments/') && pathname.endsWith('/submit')) {
      assessmentsListRef.current = assessmentsListRef.current.map((a) => (a.code === 'ASM-MAT-01' ? { ...a, state: 'submitted' } : a));
      setAssessmentsList([...assessmentsListRef.current]);
      return { ok: true, state: 'submitted' };
    }

    // Notices
    if (method === 'GET' && pathname === '/api/v8/school/notices') {
      return { notices: noticesListRef.current };
    }

    if (method === 'POST' && pathname === '/api/v8/school/notices') {
      const item = {
        id: `NOT-${noticesListRef.current.length + 1}`,
        title: body.title,
        body: body.body,
        to: body.audience === 'school' ? 'Whole school' : body.audience === 'guardians' ? 'Guardians' : 'Staff',
        status: body.publish ? 'published' : 'draft',
        published_at: body.publish ? new Date().toISOString() : null
      };
      noticesListRef.current = [item, ...noticesListRef.current];
      setNoticesList([...noticesListRef.current]);
      return { ok: true, notice: item };
    }

    // Student Today
    if (method === 'GET' && pathname === '/api/v8/school/me/today') {
      return {
        student: { name: 'Aarav Sharma', class: 'Class 8', section: 'A', admission_no: 'ADM-2026-001' },
        attendance: { today: 'present' },
        timetable: {
          weekday: 2,
          periods: [
            { period: 1, starts_at: '09:00', ends_at: '09:45', subject_name: 'Mathematics', room: 'Room 8' },
            { period: 2, starts_at: '09:45', ends_at: '10:30', subject_name: 'Science', room: 'Lab 1' }
          ]
        },
        subjects: [{ code: 'MATH', name: 'Mathematics' }, { code: 'SCI', name: 'Science' }],
        homework: [
          { subject: 'MATH', title: 'Quadratic Equations Ex 4.2', due_on: '2026-11-05' }
        ],
        results: [{ subject: 'Mathematics', name: 'Unit Test 1', score: 48, max_marks: 50 }]
      };
    }

    // Guardian Children & Child View
    if (method === 'GET' && pathname === '/api/v8/school/me/children') {
      return {
        children: [
          { link: 'LNK-01', name: 'Aarav Sharma', class: 'Class 8', section: 'A', status: 'active' },
          { link: 'LNK-02', name: 'Ananya Sharma', class: 'Class 6', section: 'B', status: 'active' }
        ]
      };
    }

    if (method === 'GET' && pathname.includes('/api/v8/school/me/children/')) {
      const link = pathname.split('/')[5];
      const isAarav = link !== 'LNK-02';
      return {
        child: {
          name: isAarav ? 'Aarav Sharma' : 'Ananya Sharma',
          class: isAarav ? 'Class 8' : 'Class 6',
          section: isAarav ? 'A' : 'B'
        },
        date: '2026-11-03',
        attendance: { today: 'present', month: { percent: isAarav ? 96 : 98 } },
        homework: [{ subject: isAarav ? 'MATH' : 'ENG', title: isAarav ? 'Algebra Homework' : 'Reading Poem', due_on: '2026-11-06' }],
        results: [{ subject: isAarav ? 'MATH' : 'ENG', name: 'Midterm', score: isAarav ? 48 : 45, max_marks: 50 }],
        notices: noticesListRef.current.filter((n) => n.status === 'published'),
        fees: {
          items: [{ code: 'FEE-2', term: 'Term 2 Tuition', amount: 14500, status: 'issued', due_on: '2026-11-20' }]
        }
      };
    }

    // Homework submission (STU002)
    if (method === 'POST' && pathname.includes('/homework/') && pathname.endsWith('/submit')) {
      return { ok: true, submitted: true, late: false };
    }

    // Connect Events (EVT001)
    if (pathname === '/api/v8/org/events/mine') {
      return { rows: eventsListRef.current };
    }

    if (pathname === '/api/v8/org/events/lookup') {
      const code = searchParams.get('code') || '';
      const found = eventsListRef.current.find((e) => e.code.toUpperCase() === code.toUpperCase());
      if (!found) throw { status: 404, message: 'Event not found with that code' };
      return { item: found };
    }

    if (pathname === '/api/v8/org/events/join') {
      eventsListRef.current = eventsListRef.current.map((e) =>
        e.code === body?.code ? { ...e, my_status: 'registered', going: e.going + 1 } : e
      );
      setEventsList([...eventsListRef.current]);
      return { ok: true, status: 'registered' };
    }

    // Sports (SPT001 / SPT004 / SPT005)
    if (pathname === '/api/v8/sports/profile') {
      if (method === 'GET') return { handle: 'arjun_k', profile: sportsProfileRef.current };
      if (!body?.adult_confirmed) throw { status: 403, message: 'Adult confirmation required' };
      const p = { adult_confirmed: true, roles: body.roles || ['player'], sports: body.sports || ['football'], level: body.level || 'intermediate', city: body.city || 'Hyderabad', discoverable: true };
      sportsProfileRef.current = p;
      setSportsProfile(p);
      return { ok: true, profile: p };
    }
    if (pathname === '/api/v8/sports/teams') {
      return { teams: [] };
    }
    if (pathname === '/api/v8/sports/matches') {
      return { matches: [] };
    }

    // Default fallback
    return { ok: true };
  }, [persona]);

  const ctx = useMemo(() => ({
    user,
    account: user,
    api,
    requireLogin: () => setPersona('teacher'),
    exit: () => setPersona('teacher')
  }), [user, api]);

  const go = useCallback((targetScreen) => {
    setScreenHistory((h) => [...h, activeScreen]);
    setActiveScreen(targetScreen);
  }, [activeScreen]);

  const back = useCallback(() => {
    if (screenHistory.length > 0) {
      const prev = screenHistory[screenHistory.length - 1];
      setScreenHistory((h) => h.slice(0, -1));
      setActiveScreen(prev);
    }
  }, [screenHistory]);

  return (
    <div className="school-review-container min-h-screen bg-[var(--bg-canvas,#f8fafc)] text-[var(--ink,#0f172a)] flex flex-col">
      <style>{`
        header.school-review-toolbar {
          position: sticky;
          top: 0;
          z-index: 99999 !important;
          background: #ffffff;
        }
        div[data-testid] {
          display: block;
          width: 100%;
        }
        .zk-page {
          position: relative !important;
          top: 0 !important;
          min-height: 500px;
          z-index: 10 !important;
        }
      `}</style>
      {/* Interactive Review Navigation Toolbar */}
      <header className="school-review-toolbar p-3 bg-[var(--panel,#ffffff)] border-b border-[var(--line,#e2e8f0)] shadow-xs flex items-center justify-between flex-wrap gap-2 sticky top-0 z-50">
        <div className="flex items-center gap-3">
          <span className="font-bold text-sm tracking-tight text-[var(--cobalt,#1d4ed8)] flex items-center gap-1.5">
            <span>🏫</span> HOWDI School & Journeys Review
          </span>
          <span className="text-xs px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-mono border border-blue-200">
            Active: {activeScreen}
          </span>
        </div>

        {/* Persona Switcher Buttons */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-xs text-gray-500 font-medium mr-1">Persona:</span>
          <button
            type="button"
            id="persona-teacher"
            onClick={() => setPersona('teacher')}
            className={`px-2.5 py-1 text-xs rounded-md font-semibold transition border cursor-pointer ${
              persona === 'teacher' ? 'bg-blue-600 text-white border-blue-600 shadow-xs' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
            }`}
          >
            👩‍🏫 Teacher
          </button>
          <button
            type="button"
            id="persona-student"
            onClick={() => setPersona('student')}
            className={`px-2.5 py-1 text-xs rounded-md font-semibold transition border cursor-pointer ${
              persona === 'student' ? 'bg-blue-600 text-white border-blue-600 shadow-xs' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
            }`}
          >
            🎒 Student
          </button>
          <button
            type="button"
            id="persona-guardian"
            onClick={() => setPersona('guardian')}
            className={`px-2.5 py-1 text-xs rounded-md font-semibold transition border cursor-pointer ${
              persona === 'guardian' ? 'bg-blue-600 text-white border-blue-600 shadow-xs' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
            }`}
          >
            👨‍👩‍👧 Guardian
          </button>
          <button
            type="button"
            id="persona-events"
            onClick={() => setPersona('events')}
            className={`px-2.5 py-1 text-xs rounded-md font-semibold transition border cursor-pointer ${
              persona === 'events' ? 'bg-blue-600 text-white border-blue-600 shadow-xs' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
            }`}
          >
            🎟️ Events
          </button>
          <button
            type="button"
            id="persona-sports"
            onClick={() => setPersona('sports')}
            className={`px-2.5 py-1 text-xs rounded-md font-semibold transition border cursor-pointer ${
              persona === 'sports' ? 'bg-blue-600 text-white border-blue-600 shadow-xs' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
            }`}
          >
            ⚽ Sports
          </button>
          <button
            type="button"
            id="persona-unauth"
            onClick={() => { setPersona('unauth'); setActiveScreen('SC02'); }}
            className={`px-2.5 py-1 text-xs rounded-md font-semibold transition border cursor-pointer ${
              persona === 'unauth' ? 'bg-amber-600 text-white border-amber-600 shadow-xs' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
            }`}
          >
            🔒 Signed Out
          </button>
          <button
            type="button"
            id="persona-error"
            onClick={() => { setPersona('error_case'); setActiveScreen('SC02'); }}
            className={`px-2.5 py-1 text-xs rounded-md font-semibold transition border cursor-pointer ${
              persona === 'error_case' ? 'bg-red-600 text-white border-red-600 shadow-xs' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
            }`}
          >
            ⚠️ 503 Fail
          </button>
        </div>

        {/* Screen Quick Links */}
        <div className="flex items-center gap-1">
          {persona === 'teacher' && (
            <>
              <button type="button" onClick={() => setActiveScreen('SC02')} className={`px-2 py-0.5 text-xs rounded ${activeScreen === 'SC02' ? 'font-bold underline' : ''}`}>SC02 Attendance</button>
              <button type="button" onClick={() => setActiveScreen('SC03')} className={`px-2 py-0.5 text-xs rounded ${activeScreen === 'SC03' ? 'font-bold underline' : ''}`}>SC03 Results</button>
              <button type="button" onClick={() => setActiveScreen('SC04')} className={`px-2 py-0.5 text-xs rounded ${activeScreen === 'SC04' ? 'font-bold underline' : ''}`}>SC04 Notices</button>
            </>
          )}
          {persona === 'student' && (
            <>
              <button type="button" onClick={() => setActiveScreen('CA08')} className={`px-2 py-0.5 text-xs rounded ${activeScreen === 'CA08' ? 'font-bold underline' : ''}`}>CA08 Today</button>
              <button type="button" onClick={() => setActiveScreen('STU002')} className={`px-2 py-0.5 text-xs rounded ${activeScreen === 'STU002' ? 'font-bold underline' : ''}`}>STU002 Submit HW</button>
            </>
          )}
          {persona === 'guardian' && (
            <button type="button" onClick={() => setActiveScreen('CA07')} className="px-2 py-0.5 text-xs rounded font-bold underline">CA07 Guardian Day</button>
          )}
          {persona === 'events' && (
            <button type="button" onClick={() => setActiveScreen('EVT001')} className="px-2 py-0.5 text-xs rounded font-bold underline">EVT001 Events</button>
          )}
          {persona === 'sports' && (
            <>
              <button type="button" onClick={() => setActiveScreen('SPT001')} className={`px-2 py-0.5 text-xs rounded ${activeScreen === 'SPT001' ? 'font-bold underline' : ''}`}>SPT001 Sports Home</button>
              <button type="button" id="btn-screen-spt005" onClick={() => setActiveScreen('SPT005')} className={`px-2 py-0.5 text-xs rounded ${activeScreen === 'SPT005' ? 'font-bold underline' : ''}`}>SPT005 18+ Gate</button>
            </>
          )}
        </div>
      </header>

      {/* Main Review Surface Mounting Actual React Screen */}
      <main className="flex-1 p-4 max-w-4xl w-full mx-auto" id="school-screen-target">
        {activeScreen === 'SC02' && <SC02 ctx={ctx} go={go} back={back} />}
        {activeScreen === 'SC03' && <SC03 ctx={ctx} go={go} back={back} />}
        {activeScreen === 'SC04' && <SC04 ctx={ctx} go={go} back={back} />}
        {activeScreen === 'CA08' && <CA08 ctx={ctx} go={go} back={back} depth={1} />}
        {activeScreen === 'CA07' && <CA07 ctx={ctx} go={go} back={back} depth={1} />}
        {activeScreen === 'STU002' && <STU002 ctx={ctx} go={go} back={back} />}
        {activeScreen === 'EVT001' && <CONNECT_EVENTS.EVT001 ctx={ctx} go={go} back={back} />}
        {activeScreen === 'SPT001' && <SPT001 ctx={ctx} go={go} back={back} />}
        {activeScreen === 'SPT004' && <SPT004 ctx={ctx} go={go} back={back} />}
        {activeScreen === 'SPT005' && <SPT005 ctx={ctx} go={go} back={back} />}
      </main>

      <footer className="p-3 border-t border-[var(--line,#e2e8f0)] bg-white text-center text-xs text-gray-500">
        HOWDI Live React Journey Review • Demonstrations Only • MONEY_DISABLED
      </footer>
    </div>
  );
}
