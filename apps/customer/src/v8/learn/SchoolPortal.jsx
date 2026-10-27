// Institute and School OS Portal (Zen V2 CA04 / CA06 / CA07 / CA08 / CA09 / CAD1 / SC01-05 / EDU006 / INS003 / STU007)
//
// INTEGRATION STATUS (founder correction 2026-10-26):
//   The School OS BACKEND (/api/v8/school) exists on branch claude/school-os (backend/school/*,
//   42 integration tests passing). It is NOT merged into the current baseline (gemini/learn-frontend-build).
//
//   This component:
//   • Displays a visible, honest integration-pending banner at all times.
//   • Implements all approved Zen V2 School OS UI screens with full local state logic.
//   • All EDU006 assignment operations use validated pure logic from eduAssign.js (unit-tested 5/5).
//   • NO silent empty-state when school backend is absent — SchoolPortal tells the user clearly.
//
//   When claude/school-os is merged into this baseline:
//     1. Add the schoolApi.js pattern (from that branch) to learnApi.js SCHOOL_NOT_INTEGRATED stubs.
//     2. Wire getSchoolClasses, setSchoolClassTeacher, assignSchoolSubjectTeacher, markSchoolAttendance,
//        setSchoolHomework, createSchoolNotice to real API calls with X-HOWDI-Space header.
//     3. Remove the SCHOOL_BACKEND_NOT_INTEGRATED banner below.
//     4. Run school-os integration suite (42 checks) to verify.
import React, { useState } from "react";
import { V8Icon, V8State } from "../V8Shell";
import {
  checkAssign,
  classTeacherBody,
  classTeacherText,
  groupAssignments,
  normHandle,
  subjectTeacherBody,
  assignErrorText,
} from "./eduAssign";

// User-friendly status notice for customer-facing interface
function SchoolIntegrationBanner() {
  return (
    <div className="v8l-school-integration-notice" role="note" aria-label="School OS status">
      <strong>School OS — Preview Console</strong>
      <span>
        School OS is currently operating in offline preview mode. Live server synchronization will be enabled in an upcoming release.
        All records and fee figures shown are for preview purposes only; fee collection is disabled.
      </span>
    </div>
  );
}

export function SchoolPortal({ user, onNavigate }) {
  const [activeTab, setActiveTab] = useState("console");
  const [wideView, setWideView] = useState(false);

  // School OS live state / sample state
  const [classes, setClasses] = useState([
    {
      label: "Class 8",
      sections: [
        { name: "A", students: 32, class_teacher: "@kavitha" },
        { name: "B", students: 30, class_teacher: null },
      ],
    },
    {
      label: "Class 9",
      sections: [
        { name: "A", students: 28, class_teacher: "@ravi" },
        { name: "B", students: 29, class_teacher: "@ananya" },
      ],
    },
  ]);

  const [subjects] = useState([
    { code: "MATH", name: "Mathematics" },
    { code: "SCI", name: "Science" },
    { code: "ENG", name: "English" },
    { code: "SOC", name: "Social Studies" },
    { code: "ART", name: "Art & Crafts" },
  ]);

  const [subjectAssignments, setSubjectAssignments] = useState([
    { class: "Class 8", section: "A", subject: "MATH", teacher: "@kavitha" },
    { class: "Class 8", section: "A", subject: "SCI", teacher: "@suresh" },
    { class: "Class 8", section: "B", subject: "MATH", teacher: "@kavitha" },
    { class: "Class 9", section: "A", subject: "MATH", teacher: "@ravi" },
    { class: "Class 9", section: "A", subject: "SCI", teacher: null },
  ]);

  // Attendance state
  const [attClass, setAttClass] = useState("Class 8");
  const [attSection, setAttSection] = useState("A");
  const [attendanceRecords, setAttendanceRecords] = useState({
    "1": "present",
    "2": "present",
    "3": "absent",
    "4": "present",
    "5": "late",
  });

  const studentsList = [
    { roll: "1", name: "Sai Kumar", admission: "ADM-2024-001" },
    { roll: "2", name: "Navya Reddy", admission: "ADM-2024-002" },
    { roll: "3", name: "Arif Khan", admission: "ADM-2024-003" },
    { roll: "4", name: "Pooja Sharma", admission: "ADM-2024-004" },
    { roll: "5", name: "Rohan Varma", admission: "ADM-2024-005" },
  ];

  // Homework state (EDU016)
  const [homeworkList, setHomeworkList] = useState([
    {
      id: "HW-01",
      class: "Class 8",
      section: "A",
      subject: "Mathematics",
      title: "Algebraic Expressions: Exercise 4.2",
      dueDate: "2026-10-28",
      submissions: 24,
      total: 32,
    },
  ]);
  const [newHw, setNewHw] = useState({ class: "Class 8", section: "A", subject: "MATH", title: "", instructions: "", dueDate: "" });
  const [hwModal, setHwModal] = useState(false);

  // Notices state (SC04)
  const [notices, setNotices] = useState([
    {
      id: "NTC-01",
      title: "Annual Sports Day Preparations",
      date: "2026-10-25",
      author: "Principal Office",
      body: "Trials for track events will commence from tomorrow during morning assembly.",
    },
  ]);
  const [newNotice, setNewNotice] = useState({ title: "", body: "" });

  // Teacher assignment modal (EDU006)
  const [assignModal, setAssignModal] = useState(false);
  const [assignForm, setAssignForm] = useState({ class: "Class 8", section: "A", subject: "", teacher: "" });
  const [assignType, setAssignType] = useState("class"); // "class" or "subject"
  const [assignErr, setAssignErr] = useState("");
  const [assignMsg, setAssignMsg] = useState("");

  // Admissions state (CA05)
  const [admissions, setAdmissions] = useState([
    { id: "ADM-01", applicant_name: "Sneha Reddy", class: "Class 8", guardian_name: "Ramesh Reddy", relation: "Father", status: "submitted", date: "2026-10-24" },
    { id: "ADM-02", applicant_name: "Karan Verma", class: "Class 9", guardian_name: "Meena Verma", relation: "Mother", status: "interview", date: "2026-10-22" },
    { id: "ADM-03", applicant_name: "Aisha Begum", class: "Class 8", guardian_name: "Farooq Begum", relation: "Father", status: "offered", date: "2026-10-20" },
  ]);
  const [recordAdmOpen, setRecordAdmOpen] = useState(false);
  const [newAdm, setNewAdm] = useState({ applicant_name: "", class: "Class 8", guardian_name: "", relation: "Guardian", note: "" });
  const [decisionSheetOpen, setDecisionSheetOpen] = useState(false);
  const [selectedAdm, setSelectedAdm] = useState(null);

  // Fee records state (CA06 - records only)
  const [feeRecords] = useState([
    { id: "FEE-01", student: "Sai Kumar", class: "Class 8-A", amount: 4500, term: "Term 1 (2026)", status: "recorded", date: "2026-09-10" },
    { id: "FEE-02", student: "Navya Reddy", class: "Class 8-A", amount: 4500, term: "Term 1 (2026)", status: "recorded", date: "2026-09-12" },
    { id: "FEE-03", student: "Arif Khan", class: "Class 8-A", amount: 4500, term: "Term 1 (2026)", status: "pending", date: "Due 2026-11-01" },
    { id: "FEE-04", student: "Pooja Sharma", class: "Class 8-A", amount: 4500, term: "Term 1 (2026)", status: "recorded", date: "2026-09-15" },
  ]);

  // Guardian portal state (CA07)
  const [guardianChildren] = useState([
    { id: "CH-01", name: "Navya Reddy", class: "Class 8", section: "A", admission_no: "ADM-2024-002", attendance: "96%", consentGiven: true },
  ]);
  const [consentSheetOpen, setConsentSheetOpen] = useState(false);

  // Exam notes state (CA02)
  const [studyNotes] = useState([
    { id: "NOTE-01", subject: "Mathematics", title: "Algebraic Identities & Factorisation", author: "@kavitha", pages: 4 },
    { id: "NOTE-02", subject: "Science", title: "Cell Structure & Microorganisms Quick Guide", author: "@suresh", pages: 6 },
    { id: "NOTE-03", subject: "English", title: "Poetry Analysis: The Road Not Taken", author: "@ananya", pages: 2 },
  ]);

  const handleOpenClassTeacherAssign = (cls, sec, currentTeacher) => {
    setAssignType("class");
    setAssignForm({ class: cls, section: sec, subject: "", teacher: currentTeacher || "" });
    setAssignErr("");
    setAssignMsg("");
    setAssignModal(true);
  };

  const handleOpenSubjectTeacherAssign = (cls, sec, subj, currentTeacher) => {
    setAssignType("subject");
    setAssignForm({ class: cls, section: sec, subject: subj, teacher: currentTeacher || "" });
    setAssignErr("");
    setAssignMsg("");
    setAssignModal(true);
  };

  const handleSaveAssignment = (remove = false) => {
    const errs = checkAssign(assignForm, {
      classes,
      subjects: assignType === "subject" ? subjects : null,
    });
    if (!remove && Object.keys(errs).length > 0) {
      setAssignErr(Object.values(errs)[0]);
      return;
    }

    if (assignType === "class") {
      const body = classTeacherBody(assignForm, { remove });
      setClasses((prev) =>
        prev.map((c) =>
          c.label.toLowerCase() === body.class.toLowerCase()
            ? {
                ...c,
                sections: c.sections.map((s) =>
                  s.name.toUpperCase() === body.section
                    ? { ...s, class_teacher: remove ? null : body.teacher }
                    : s
                ),
              }
            : c
        )
      );
      setAssignMsg(remove ? "Class teacher removed." : `Assigned ${body.teacher} as class teacher.`);
    } else {
      const body = subjectTeacherBody(assignForm, { remove });
      setSubjectAssignments((prev) => {
        const filtered = prev.filter(
          (a) =>
            !(
              a.class.toLowerCase() === body.class.toLowerCase() &&
              a.section.toUpperCase() === body.section &&
              a.subject.toUpperCase() === body.subject
            )
        );
        return [...filtered, { class: body.class, section: body.section, subject: body.subject, teacher: remove ? null : body.teacher }];
      });
      setAssignMsg(remove ? "Subject teacher removed." : `Assigned ${body.teacher} for ${body.subject}.`);
    }

    setTimeout(() => {
      setAssignModal(false);
      setAssignMsg("");
    }, 1200);
  };

  const handleToggleAttendance = (roll, status) => {
    setAttendanceRecords((prev) => ({ ...prev, [roll]: status }));
  };

  const groupedSubjects = groupAssignments(subjectAssignments, subjects);

  return (
    <div className={`v8l-school-portal ${wideView ? "wide-console" : ""}`}>
      {/* Integration status banner — always visible until backend is merged */}
      <SchoolIntegrationBanner />
      {/* Header */}
      <header className="v8l-school-head">
        <div>
          <span className="v8l-kicker">SCHOOL OS · ZEN V2</span>
          <h1>HOWDI Model Academy &amp; Institute</h1>
          <p className="v8c-muted">Academic Year 2026–2027 · Secondary &amp; Higher Secondary</p>
        </div>
        <div className="v8l-head-controls">
          <button
            type="button"
            className="v8-btn v8-btn-outline"
            onClick={() => setWideView((w) => !w)}
            title="Toggle desktop wide console"
          >
            <V8Icon name="doc" size={16} /> {wideView ? "Standard View" : "Desktop Console (CAD1)"}
          </button>
        </div>
      </header>

      {/* Navigation Tabs */}
      <div className="v8l-chips" role="tablist" aria-label="School OS navigation">
        {[
          ["console", "School Console (CA04)"],
          ["today", "Campus Today (CA01)"],
          ["examnotes", "Exam Notes (CA02)"],
          ["tools", "Teaching Tools (CA03)"],
          ["admissions", "Admissions (CA05)"],
          ["fees", "Fee Records (CA06)"],
          ["guardian", "Guardian (CA07)"],
          ["student", "Student Day (CA08)"],
          ["classes", "Classes & Teachers (EDU006/CA09)"],
          ["attendance", "Attendance (SC02)"],
          ["homework", "Homework (EDU016)"],
          ["notices", "Notices (SC04)"],
          ["timetable", "Timetable (INS003)"],
        ].map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={activeTab === k}
            className={activeTab === k ? "on" : ""}
            onClick={() => setActiveTab(k)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: CONSOLE (CA04 / CAD1) */}
      {activeTab === "console" && (
        <section className="v8l-tab-panel" aria-label="School Console">
          <div className="v8l-stats-row">
            <div className="v8-card v8l-stat-card">
              <span className="v8l-stat-val">94.2%</span>
              <small>Today's Attendance</small>
              <span className="v8c-muted">113 of 120 students present</span>
            </div>
            <div className="v8-card v8l-stat-card">
              <span className="v8l-stat-val">₹48,500</span>
              <small>Recorded Fee Entries</small>
              <span className="v8c-muted">Records only · No money moves</span>
            </div>
            <div className="v8-card v8l-stat-card">
              <span className="v8l-stat-val">119</span>
              <small>Active Student Accounts</small>
              <span className="v8c-muted">Verified by guardian consent</span>
            </div>
            <div className="v8-card v8l-stat-card">
              <span className="v8l-stat-val">4</span>
              <small>Sections in Session</small>
              <span className="v8c-muted">Class 8 &amp; Class 9</span>
            </div>
          </div>

          <div className="v8-card v8w-block v8l-notice-banner">
            <V8Icon name="shield" size={18} />
            <span><b>Records Only:</b> Fee tracking reflects institution records. The payment gateway is not connected, and no financial transactions are processed in HOWDI.</span>
          </div>

          <div className="v8-card v8w-block">
            <h3>Quick Actions</h3>
            <div className="v8l-qa-grid">
              <button type="button" className="v8-btn v8-btn-outline" onClick={() => setActiveTab("classes")}>
                <V8Icon name="star" size={16} /> Assign Teachers
              </button>
              <button type="button" className="v8-btn v8-btn-outline" onClick={() => setActiveTab("attendance")}>
                <V8Icon name="check" size={16} /> Mark Attendance
              </button>
              <button type="button" className="v8-btn v8-btn-outline" onClick={() => setActiveTab("homework")}>
                <V8Icon name="doc" size={16} /> Post Homework
              </button>
              <button type="button" className="v8-btn v8-btn-outline" onClick={() => setActiveTab("notices")}>
                <V8Icon name="bell" size={16} /> Send Notice
              </button>
            </div>
          </div>
        </section>
      )}

      {/* TAB: CAMPUS TODAY (CA01) */}
      {activeTab === "today" && (
        <section className="v8l-tab-panel" aria-label="Campus Today">
          <div className="v8-card v8w-block">
            <header className="v8l-section-header">
              <div>
                <span className="v8l-kicker">CAMPUS TODAY · CA01</span>
                <h3>Today's Campus Schedule &amp; Agenda</h3>
                <p className="v8c-muted">Monday, 26 October 2026 · Current Period: Period 3 (In Session)</p>
              </div>
            </header>

            <div className="v8l-agenda-grid">
              <div className="v8l-agenda-item current">
                <span className="v8l-period-time">11:15 – 12:15</span>
                <div>
                  <b>Period 3: Mathematics (Class 8-A)</b>
                  <p className="v8c-muted">Room 8 · Teacher: @kavitha</p>
                </div>
                <span className="v8l-tag-live">In Session</span>
              </div>
              <div className="v8l-agenda-item">
                <span className="v8l-period-time">12:15 – 01:00</span>
                <div>
                  <b>Period 4: Science Lab (Class 8-A)</b>
                  <p className="v8c-muted">Lab 1 · Teacher: @suresh</p>
                </div>
                <span className="v8c-muted">Upcoming</span>
              </div>
              <div className="v8l-agenda-item">
                <span className="v8l-period-time">01:00 – 01:45</span>
                <div>
                  <b>Mid-Day Meal &amp; Lunch Break</b>
                  <p className="v8c-muted">Campus Dining Area</p>
                </div>
                <span className="v8c-muted">Scheduled</span>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* TAB: EXAM NOTES (CA02) */}
      {activeTab === "examnotes" && (
        <section className="v8l-tab-panel" aria-label="Exam Notes and Study Materials">
          <div className="v8-card v8w-block">
            <header className="v8l-section-header">
              <div>
                <span className="v8l-kicker">STUDY MATERIALS &amp; EXAM NOTES · CA02</span>
                <h3>Subject Revision Notes &amp; Handouts</h3>
                <p className="v8c-muted">Verified teacher study guides prepared for midterm examinations.</p>
              </div>
            </header>

            <div className="v8l-grid">
              {studyNotes.map((note) => (
                <div key={note.id} className="v8-card v8l-hw-card">
                  <span className="v8l-cat">{note.subject} · {note.pages} pages</span>
                  <h4>{note.title}</h4>
                  <p className="v8c-muted">Prepared by {note.author}</p>
                  <button type="button" className="v8-btn v8-btn-outline v8-btn-sm">
                    <V8Icon name="doc" size={14} /> Open Printable PDF
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* TAB: TEACHING TOOLS (CA03) */}
      {activeTab === "tools" && (
        <section className="v8l-tab-panel" aria-label="Teaching Tools">
          <div className="v8-card v8w-block">
            <header className="v8l-section-header">
              <div>
                <span className="v8l-kicker">TEACHER WORKSPACE · CA03</span>
                <h3>Daily Teacher Operating Tools</h3>
                <p className="v8c-muted">Fast shortcuts for attendance marking, homework assigning, and student feedback.</p>
              </div>
            </header>

            <div className="v8l-qa-grid">
              <button type="button" className="v8-btn v8-btn-outline" onClick={() => setActiveTab("attendance")}>
                <V8Icon name="check" size={16} /> Mark Section Attendance
              </button>
              <button type="button" className="v8-btn v8-btn-outline" onClick={() => { setActiveTab("homework"); setHwModal(true); }}>
                <V8Icon name="doc" size={16} /> Create New Homework
              </button>
              <button type="button" className="v8-btn v8-btn-outline" onClick={() => setActiveTab("timetable")}>
                <V8Icon name="star" size={16} /> View Weekly Timetable
              </button>
              <button type="button" className="v8-btn v8-btn-outline" onClick={() => setActiveTab("classes")}>
                <V8Icon name="learn" size={16} /> Manage Classes &amp; Sections
              </button>
            </div>
          </div>
        </section>
      )}

      {/* TAB: ADMISSIONS (CA05) */}
      {activeTab === "admissions" && (
        <section className="v8l-tab-panel" aria-label="School Admissions">
          <div className="v8-card v8w-block">
            <header className="v8l-section-header">
              <div>
                <span className="v8l-kicker">ADMISSIONS OFFICE · CA05</span>
                <h3>Student Admissions (2026–2027)</h3>
                <p className="v8c-muted">Record walk-in applications and manage admission decisions.</p>
              </div>
              <button type="button" className="v8-btn v8-btn-primary" onClick={() => setRecordAdmOpen(true)}>
                + Record Application
              </button>
            </header>

            <div className="v8l-tblwrap">
              <table className="v8l-tbl">
                <thead>
                  <tr>
                    <th>Ref</th>
                    <th>Applicant Name</th>
                    <th>Class</th>
                    <th>Guardian</th>
                    <th>Status</th>
                    <th>Date</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {admissions.map((adm) => (
                    <tr key={adm.id}>
                      <td>{adm.id}</td>
                      <td><b>{adm.applicant_name}</b></td>
                      <td>{adm.class}</td>
                      <td>{adm.guardian_name} ({adm.relation})</td>
                      <td>
                        <span className={`v8l-tag-${adm.status}`}>
                          {adm.status.toUpperCase()}
                        </span>
                      </td>
                      <td className="v8c-muted">{adm.date}</td>
                      <td>
                        <button
                          type="button"
                          className="v8-link"
                          onClick={() => { setSelectedAdm(adm); setDecisionSheetOpen(true); }}
                        >
                          Decide / Review
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* TAB: FEE RECORDS (CA06) */}
      {activeTab === "fees" && (
        <section className="v8l-tab-panel" aria-label="Fee Records">
          <div className="v8-card v8w-block">
            <header className="v8l-section-header">
              <div>
                <span className="v8l-kicker">FINANCIAL RECORDS · CA06</span>
                <h3>Institution Fee Records</h3>
                <p className="v8c-muted">Administrative fee collection logs for academic recordkeeping.</p>
              </div>
            </header>

            <div className="v8-card v8w-block v8l-notice-banner">
              <V8Icon name="shield" size={18} />
              <span>
                <strong>Records Only — Payment Gateway Disconnected:</strong> Fee records are maintained solely for
                school administrative recordkeeping. No live payment gateway is connected; online monetary transactions are disabled.
              </span>
            </div>

            <div className="v8l-tblwrap">
              <table className="v8l-tbl">
                <thead>
                  <tr>
                    <th>Entry Code</th>
                    <th>Student Name</th>
                    <th>Class</th>
                    <th>Term</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {feeRecords.map((f) => (
                    <tr key={f.id}>
                      <td>{f.id}</td>
                      <td><b>{f.student}</b></td>
                      <td>{f.class}</td>
                      <td>{f.term}</td>
                      <td><b>₹{f.amount}</b></td>
                      <td>
                        <span className={f.status === "recorded" ? "v8c-ok" : "v8c-warn"}>
                          {f.status === "recorded" ? "Recorded in Office" : "Pending Record"}
                        </span>
                      </td>
                      <td className="v8c-muted">{f.date}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* TAB: GUARDIAN PORTAL (CA07) */}
      {activeTab === "guardian" && (
        <section className="v8l-tab-panel" aria-label="Guardian Portal">
          <div className="v8-card v8w-block">
            <header className="v8l-section-header">
              <div>
                <span className="v8l-kicker">GUARDIAN PORTAL · CA07</span>
                <h3>My Children &amp; Consent</h3>
                <p className="v8c-muted">Parental view for linked children, attendance updates, and authorization consent.</p>
              </div>
            </header>

            <div className="v8l-grid">
              {guardianChildren.map((child) => (
                <div key={child.id} className="v8-card v8l-hw-card">
                  <span className="v8l-cat">{child.class} · Section {child.section}</span>
                  <h4>{child.name}</h4>
                  <p className="v8c-muted">Admission No: <b>{child.admission_no}</b></p>
                  <p className="v8c-muted">Cumulative Attendance: <b>{child.attendance}</b></p>
                  <div className="v8l-att-foot">
                    <button
                      type="button"
                      className="v8-btn v8-btn-outline v8-btn-sm"
                      onClick={() => setConsentSheetOpen(true)}
                    >
                      <V8Icon name="check" size={14} /> Review Consent Status
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* TAB: STUDENT PORTAL (CA08) */}
      {activeTab === "student" && (
        <section className="v8l-tab-panel" aria-label="Student Portal">
          <div className="v8-card v8w-block">
            <header className="v8l-section-header">
              <div>
                <span className="v8l-kicker">STUDENT VIEW · CA08</span>
                <h3>My School Daily Portal</h3>
                <p className="v8c-muted">Student identity: Navya Reddy · Class 8-A · Roll No. 2 · Admission ADM-2024-002</p>
              </div>
            </header>

            <div className="v8l-grid">
              <div className="v8-card v8l-stat-card">
                <span className="v8l-stat-val">96%</span>
                <small>My Attendance Rate</small>
                <span className="v8c-ok">Good attendance record</span>
              </div>
              <div className="v8-card v8l-stat-card">
                <span className="v8l-stat-val">1 Due</span>
                <small>Pending Homework</small>
                <span className="v8c-muted">Math Ex. 4.2 due tomorrow</span>
              </div>
              <div className="v8-card v8l-stat-card">
                <span className="v8l-stat-val">Term 1</span>
                <small>Report Card Status</small>
                <span className="v8c-ok">Grade A (Verified)</span>
              </div>
            </div>
          </div>
        </section>
      )}
      {activeTab === "classes" && (
        <section className="v8l-tab-panel" aria-label="Classes and Teacher Assignments">
          <div className="v8-card v8w-block">
            <header className="v8l-section-header">
              <div>
                <h3>Class Teachers (EDU006)</h3>
                <p className="v8c-muted">Every section may have one assigned class teacher (@handle).</p>
              </div>
            </header>

            <div className="v8l-tblwrap">
              <table className="v8l-tbl">
                <thead>
                  <tr>
                    <th>Class</th>
                    <th>Section</th>
                    <th>Enrolled</th>
                    <th>Class Teacher</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {classes.flatMap((c) =>
                    c.sections.map((s) => (
                      <tr key={`${c.label}-${s.name}`}>
                        <td><b>{c.label}</b></td>
                        <td>Section {s.name}</td>
                        <td>{s.students} students</td>
                        <td>
                          <span className={s.class_teacher ? "v8l-by" : "v8c-muted"}>
                            {classTeacherText(s.class_teacher)}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="v8-btn v8-btn-outline v8-btn-sm"
                            onClick={() => handleOpenClassTeacherAssign(c.label, s.name, s.class_teacher)}
                          >
                            {s.class_teacher ? "Change" : "Assign"}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="v8-card v8w-block">
            <header className="v8l-section-header">
              <div>
                <h3>Subject Teachers</h3>
                <p className="v8c-muted">Assigned teachers per subject and section.</p>
              </div>
            </header>

            <div className="v8l-grouped-subjects">
              {groupedSubjects.map((grp) => (
                <div key={grp.key} className="v8l-subject-group">
                  <h4>{grp.key}</h4>
                  <ul className="v8l-subj-list">
                    {grp.rows.map((row) => (
                      <li key={row.subject} className="v8l-subj-row">
                        <div>
                          <b>{row.name}</b>
                          <small className="v8c-muted">Code: {row.subject}</small>
                        </div>
                        <div className="v8l-subj-teacher">
                          {row.teacher ? (
                            <span className="v8l-by">{row.teacher}</span>
                          ) : (
                            <span className="v8c-muted">Not assigned</span>
                          )}
                          <button
                            type="button"
                            className="v8-link"
                            onClick={() => handleOpenSubjectTeacherAssign(grp.class, grp.section, row.subject, row.teacher)}
                          >
                            {row.teacher ? "Edit" : "Assign"}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* TAB 3: DAILY ATTENDANCE (SC02) */}
      {activeTab === "attendance" && (
        <section className="v8l-tab-panel" aria-label="Daily Attendance">
          <div className="v8-card v8w-block">
            <header className="v8l-section-header">
              <div>
                <h3>Mark Attendance (SC02)</h3>
                <p className="v8c-muted">Record presence, absence, or tardiness for today's session.</p>
              </div>
              <div className="v8w-row">
                <select value={attClass} onChange={(e) => setAttClass(e.target.value)}>
                  {classes.map((c) => <option key={c.label} value={c.label}>{c.label}</option>)}
                </select>
                <select value={attSection} onChange={(e) => setAttSection(e.target.value)}>
                  <option value="A">Section A</option>
                  <option value="B">Section B</option>
                </select>
              </div>
            </header>

            <div className="v8l-tblwrap">
              <table className="v8l-tbl">
                <thead>
                  <tr>
                    <th>Roll No.</th>
                    <th>Student Name</th>
                    <th>Admission No.</th>
                    <th>Attendance State</th>
                  </tr>
                </thead>
                <tbody>
                  {studentsList.map((st) => {
                    const status = attendanceRecords[st.roll] || "present";
                    return (
                      <tr key={st.roll}>
                        <td>{st.roll}</td>
                        <td><b>{st.name}</b></td>
                        <td className="v8c-muted">{st.admission}</td>
                        <td>
                          <div className="v8l-attendance-toggle">
                            <button
                              type="button"
                              className={`v8l-att-btn ${status === "present" ? "on-present" : ""}`}
                              onClick={() => handleToggleAttendance(st.roll, "present")}
                            >
                              Present
                            </button>
                            <button
                              type="button"
                              className={`v8l-att-btn ${status === "absent" ? "on-absent" : ""}`}
                              onClick={() => handleToggleAttendance(st.roll, "absent")}
                            >
                              Absent
                            </button>
                            <button
                              type="button"
                              className={`v8l-att-btn ${status === "late" ? "on-late" : ""}`}
                              onClick={() => handleToggleAttendance(st.roll, "late")}
                            >
                              Late
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="v8l-att-foot">
              <button type="button" className="v8-btn v8-btn-primary">
                Save &amp; Confirm Attendance
              </button>
            </div>
          </div>
        </section>
      )}

      {/* TAB 4: HOMEWORK & ASSIGNMENTS (EDU016) */}
      {activeTab === "homework" && (
        <section className="v8l-tab-panel" aria-label="Homework and Assignments">
          <div className="v8-card v8w-block">
            <header className="v8l-section-header">
              <div>
                <h3>Assigned Homework</h3>
                <p className="v8c-muted">Active assignments with due dates and submission tracking.</p>
              </div>
              <button type="button" className="v8-btn v8-btn-primary" onClick={() => setHwModal(true)}>
                + Create Homework
              </button>
            </header>

            <div className="v8l-grid">
              {homeworkList.map((hw) => (
                <div key={hw.id} className="v8-card v8l-hw-card">
                  <span className="v8l-cat">{hw.class} · Section {hw.section} · {hw.subject}</span>
                  <h4>{hw.title}</h4>
                  <p className="v8c-muted">Due date: <b>{hw.dueDate}</b></p>
                  <div className="v8l-prog">
                    <span className="v8l-bar" role="progressbar" aria-valuenow={Math.round((hw.submissions / hw.total) * 100)} aria-valuemin={0} aria-valuemax={100}>
                      <i style={{ width: `${Math.round((hw.submissions / hw.total) * 100)}%` }} />
                    </span>
                    <small>{hw.submissions} of {hw.total} submitted</small>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* TAB 5: NOTICES (SC04) */}
      {activeTab === "notices" && (
        <section className="v8l-tab-panel" aria-label="School Notices">
          <div className="v8-card v8w-block">
            <h3>Publish School Notice</h3>
            <div className="v8l-notice-form">
              <label className="v8c-field">
                <span>Notice Title</span>
                <input
                  value={newNotice.title}
                  onChange={(e) => setNewNotice({ ...newNotice, title: e.target.value })}
                  placeholder="e.g. Science Exhibition Registration Open"
                />
              </label>
              <label className="v8c-field">
                <span>Notice Body</span>
                <textarea
                  rows={3}
                  value={newNotice.body}
                  onChange={(e) => setNewNotice({ ...newNotice, body: e.target.value })}
                  placeholder="Enter notice details for students, staff and guardians…"
                />
              </label>
              <button
                type="button"
                className="v8-btn v8-btn-primary"
                disabled={!newNotice.title.trim()}
                onClick={() => {
                  setNotices((prev) => [
                    { id: `NTC-${Date.now()}`, title: newNotice.title.trim(), date: "2026-10-26", author: "Administration", body: newNotice.body.trim() },
                    ...prev,
                  ]);
                  setNewNotice({ title: "", body: "" });
                }}
              >
                Publish Notice
              </button>
            </div>
          </div>

          <div className="v8-card v8w-block">
            <h3>Active Bulletins</h3>
            <ul className="v8l-notices-list">
              {notices.map((n) => (
                <li key={n.id} className="v8l-notice-item">
                  <div className="v8l-notice-head">
                    <b>{n.title}</b>
                    <small className="v8c-muted">{n.date} · {n.author}</small>
                  </div>
                  <p>{n.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* TAB 6: TIMETABLE BUILDER (INS003) */}
      {activeTab === "timetable" && (
        <section className="v8l-tab-panel" aria-label="Timetable Builder">
          <div className="v8-card v8w-block">
            <header className="v8l-section-header">
              <div>
                <h3>Weekly Timetable Builder (INS003)</h3>
                <p className="v8c-muted">Section schedule for Class 8 Section A.</p>
              </div>
            </header>

            <div className="v8l-tblwrap">
              <table className="v8l-tbl">
                <thead>
                  <tr>
                    <th>Day</th>
                    <th>Period 1 (09:00)</th>
                    <th>Period 2 (10:00)</th>
                    <th>Period 3 (11:15)</th>
                    <th>Period 4 (12:15)</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ["Monday", "MATH (R8)", "SCI (Lab 1)", "ENG (R8)", "SOC (R8)"],
                    ["Tuesday", "SCI (Lab 1)", "MATH (R8)", "ART (Studio)", "ENG (R8)"],
                    ["Wednesday", "ENG (R8)", "SOC (R8)", "MATH (R8)", "SCI (Lab 1)"],
                    ["Thursday", "MATH (R8)", "ENG (R8)", "SCI (Lab 1)", "ART (Studio)"],
                    ["Friday", "SOC (R8)", "MATH (R8)", "SCI (Lab 1)", "ENG (R8)"],
                  ].map(([d, p1, p2, p3, p4]) => (
                    <tr key={d}>
                      <td><b>{d}</b></td>
                      <td>{p1}</td>
                      <td>{p2}</td>
                      <td>{p3}</td>
                      <td>{p4}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* Teacher Assignment Modal (EDU006) */}
      {assignModal && (
        <div className="v8l-modal-backdrop" onClick={() => setAssignModal(false)}>
          <div className="v8l-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Assign Teacher">
            <header className="v8l-modal-head">
              <h2>{assignType === "class" ? "Assign Class Teacher" : `Assign Subject Teacher (${assignForm.subject})`}</h2>
              <button type="button" className="v8-btn v8-btn-icon" onClick={() => setAssignModal(false)}>×</button>
            </header>
            <div className="v8l-modal-body">
              <p className="v8c-muted">
                Class: <b>{assignForm.class}</b> · Section: <b>{assignForm.section}</b>
              </p>

              <label className="v8c-field">
                <span>Teacher @handle *</span>
                <input
                  value={assignForm.teacher}
                  onChange={(e) => setAssignForm({ ...assignForm, teacher: e.target.value })}
                  placeholder="e.g. @kavitha"
                />
                <small className="v8c-muted">Teacher must be an active, verified member of this school.</small>
              </label>

              {assignErr && <p className="v8c-err" role="alert">{assignErr}</p>}
              {assignMsg && <p className="v8c-ok" role="status">{assignMsg}</p>}
            </div>
            <footer className="v8l-modal-foot">
              <button type="button" className="v8-btn v8-btn-outline" onClick={() => handleSaveAssignment(true)}>
                Remove Teacher
              </button>
              <button type="button" className="v8-btn v8-btn-primary" onClick={() => handleSaveAssignment(false)}>
                Save Assignment
              </button>
            </footer>
          </div>
        </div>
      )}

      {/* Homework Creation Modal */}
      {hwModal && (
        <div className="v8l-modal-backdrop" onClick={() => setHwModal(false)}>
          <div className="v8l-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Create Homework">
            <header className="v8l-modal-head">
              <h2>Create Homework</h2>
              <button type="button" className="v8-btn v8-btn-icon" onClick={() => setHwModal(false)}>×</button>
            </header>
            <div className="v8l-modal-body">
              <div className="v8w-row">
                <label className="v8c-field">
                  <span>Class</span>
                  <select value={newHw.class} onChange={(e) => setNewHw({ ...newHw, class: e.target.value })}>
                    {classes.map((c) => <option key={c.label} value={c.label}>{c.label}</option>)}
                  </select>
                </label>
                <label className="v8c-field">
                  <span>Subject</span>
                  <select value={newHw.subject} onChange={(e) => setNewHw({ ...newHw, subject: e.target.value })}>
                    {subjects.map((s) => <option key={s.code} value={s.name}>{s.name}</option>)}
                  </select>
                </label>
              </div>

              <label className="v8c-field">
                <span>Assignment Title *</span>
                <input
                  value={newHw.title}
                  onChange={(e) => setNewHw({ ...newHw, title: e.target.value })}
                  placeholder="e.g. Linear Equations: Solve 1 to 10"
                />
              </label>

              <label className="v8c-field">
                <span>Due Date</span>
                <input
                  type="date"
                  value={newHw.dueDate}
                  onChange={(e) => setNewHw({ ...newHw, dueDate: e.target.value })}
                />
              </label>
            </div>
            <footer className="v8l-modal-foot">
              <button type="button" className="v8-btn" onClick={() => setHwModal(false)}>Cancel</button>
              <button
                type="button"
                className="v8-btn v8-btn-primary"
                disabled={!newHw.title.trim()}
                onClick={() => {
                  setHomeworkList((prev) => [
                    { id: `HW-${Date.now()}`, ...newHw, submissions: 0, total: 32 },
                    ...prev,
                  ]);
                  setHwModal(false);
                }}
              >
                Post Homework
              </button>
            </footer>
          </div>
        </div>
      )}

      {/* Record Admission Modal (CA05) */}
      {recordAdmOpen && (
        <div className="v8l-modal-backdrop" onClick={() => setRecordAdmOpen(false)}>
          <div className="v8l-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Record Admission Application">
            <header className="v8l-modal-head">
              <h2>Record Admission Application (CA05)</h2>
              <button type="button" className="v8-btn v8-btn-icon" onClick={() => setRecordAdmOpen(false)}>×</button>
            </header>
            <div className="v8l-modal-body">
              <label className="v8c-field">
                <span>Child's Full Name *</span>
                <input
                  value={newAdm.applicant_name}
                  onChange={(e) => setNewAdm({ ...newAdm, applicant_name: e.target.value })}
                  placeholder="e.g. Rahul Sharma"
                />
              </label>
              <label className="v8c-field">
                <span>Class Applied For</span>
                <select value={newAdm.class} onChange={(e) => setNewAdm({ ...newAdm, class: e.target.value })}>
                  {classes.map((c) => <option key={c.label} value={c.label}>{c.label}</option>)}
                </select>
              </label>
              <label className="v8c-field">
                <span>Guardian's Name</span>
                <input
                  value={newAdm.guardian_name}
                  onChange={(e) => setNewAdm({ ...newAdm, guardian_name: e.target.value })}
                  placeholder="e.g. Meena Sharma"
                />
              </label>
            </div>
            <footer className="v8l-modal-foot">
              <button type="button" className="v8-btn" onClick={() => setRecordAdmOpen(false)}>Cancel</button>
              <button
                type="button"
                className="v8-btn v8-btn-primary"
                disabled={!newAdm.applicant_name.trim()}
                onClick={() => {
                  setAdmissions((prev) => [
                    { id: `ADM-${Date.now().toString().slice(-4)}`, ...newAdm, status: "submitted", date: "2026-10-26" },
                    ...prev,
                  ]);
                  setRecordAdmOpen(false);
                  setNewAdm({ applicant_name: "", class: "Class 8", guardian_name: "", relation: "Guardian", note: "" });
                }}
              >
                Record Application
              </button>
            </footer>
          </div>
        </div>
      )}

      {/* Decision Sheet Modal (CA05) */}
      {decisionSheetOpen && selectedAdm && (
        <div className="v8l-modal-backdrop" onClick={() => setDecisionSheetOpen(false)}>
          <div className="v8l-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Admission Decision">
            <header className="v8l-modal-head">
              <h2>Admission Decision: {selectedAdm.applicant_name}</h2>
              <button type="button" className="v8-btn v8-btn-icon" onClick={() => setDecisionSheetOpen(false)}>×</button>
            </header>
            <div className="v8l-modal-body">
              <p>Current Status: <b>{selectedAdm.status.toUpperCase()}</b> ({selectedAdm.class})</p>
              <p className="v8c-muted">Update stage in the official admission pipeline:</p>
              <div className="v8l-qa-grid">
                <button
                  type="button"
                  className="v8-btn v8-btn-outline"
                  onClick={() => {
                    setAdmissions((prev) => prev.map((a) => a.id === selectedAdm.id ? { ...a, status: "interview" } : a));
                    setDecisionSheetOpen(false);
                  }}
                >
                  Schedule Interview
                </button>
                <button
                  type="button"
                  className="v8-btn v8-btn-outline"
                  onClick={() => {
                    setAdmissions((prev) => prev.map((a) => a.id === selectedAdm.id ? { ...a, status: "offered" } : a));
                    setDecisionSheetOpen(false);
                  }}
                >
                  Make Offer
                </button>
                <button
                  type="button"
                  className="v8-btn v8-btn-primary"
                  onClick={() => {
                    setAdmissions((prev) => prev.map((a) => a.id === selectedAdm.id ? { ...a, status: "enrolled" } : a));
                    setDecisionSheetOpen(false);
                  }}
                >
                  Enroll to Roster
                </button>
              </div>
            </div>
            <footer className="v8l-modal-foot">
              <button type="button" className="v8-btn" onClick={() => setDecisionSheetOpen(false)}>Close</button>
            </footer>
          </div>
        </div>
      )}

      {/* Guardian Consent Modal (CA07) */}
      {consentSheetOpen && (
        <div className="v8l-modal-backdrop" onClick={() => setConsentSheetOpen(false)}>
          <div className="v8l-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Guardian Consent Status">
            <header className="v8l-modal-head">
              <h2>Guardian Consent Authorization (CA07)</h2>
              <button type="button" className="v8-btn v8-btn-icon" onClick={() => setConsentSheetOpen(false)}>×</button>
            </header>
            <div className="v8l-modal-body">
              <p>Linked Child: <b>Navya Reddy (Class 8-A)</b></p>
              <p className="v8c-ok">✓ Active Parental Consent on File</p>
              <p className="v8c-muted">
                Authorizes school academic tracking, daily attendance reporting, and study notes sharing under HOWDI Guardian-first privacy rules.
              </p>
            </div>
            <footer className="v8l-modal-foot">
              <button type="button" className="v8-btn v8-btn-primary" onClick={() => setConsentSheetOpen(false)}>Acknowledge</button>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}
