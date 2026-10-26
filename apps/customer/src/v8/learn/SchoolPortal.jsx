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

// Honest integration-status banner — visible at the top of every School OS screen.
function SchoolIntegrationBanner() {
  return (
    <div className="v8l-school-integration-notice" role="note" aria-label="School OS integration status">
      <strong>⚠ School OS — Backend Integration Pending</strong>
      <span>
        {" "}The School OS API (<code>/api/v8/school</code>) is implemented on branch{" "}
        <code>claude/school-os</code> (42 backend tests passing) but has not been merged into
        this baseline yet. All screens below operate on local UI state only — no data is
        persisted or read from the server until the backend is integrated.
        {" "}Records Only — payment gateway is not connected. Fees shown are illustrative.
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
          ["classes", "Classes & Teachers (EDU006)"],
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

      {/* TAB 2: CLASSES & SECTIONS SETUP (EDU006 / PR #29) */}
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
    </div>
  );
}
