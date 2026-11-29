// Mounted SC02 attendance contract fixture. School, accounts and class records are synthetic.
import React from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { SC02 } from "../../src/v8/zen/learn/SchoolTools.jsx";
import "../../src/v8/zen/zen-kit.css";

const account = "SYNTHETIC-TEACHER";
const calls = { reads: [], writes: [] };
window.__attendanceCalls = calls;

const ctx = {
  user: { public_username: "teacher-example", display_name: "Teacher Example" },
  sessionBoundary: "synthetic-sc02-teacher-session",
  authEpoch: 1,
  api: async (path, options = {}) => {
    const method = options.method || "GET";
    if (path === "/api/v8/org/spaces") {
      return { spaces: [{ code: "SCH-SYNTHETIC", name: "Synthetic School", kind: "school" }] };
    }
    if (path === "/api/v8/school/me/classes") {
      return { classes: [
        { class: "Class 8", section: "A", year: "2026-27", is_class_teacher: true, students: 1 },
        { class: "Class 8", section: "A", year: "2025-26", is_class_teacher: false, students: 1 },
      ], subjects: [] };
    }
    if (path.startsWith("/api/v8/school/attendance?") && method === "GET") {
      const params = new URL(path, window.location.origin).searchParams;
      const record = { year: params.get("year"), class: params.get("class"), section: params.get("section"), date: params.get("date"), period: 0,
        summary: { students: 1, marked: 0, present: 0, percent: null },
        students: [{ admission_no: "ADM-SYNTHETIC", name: "Student Example", status: null }] };
      calls.reads.push(record);
      return record;
    }
    if (path === "/api/v8/school/attendance" && method === "POST") {
      calls.writes.push(structuredClone(options.body));
      return { year: options.body.year, class: options.body.class, section: options.body.section, date: options.body.date, period: 0, saved: options.body.marks.length, unknown: [] };
    }
    if (path === "/api/v8/org/roles") return { roles: [], you: [] };
    if (path === "/api/v8/org/members") return { members: [] };
    throw new Error(`Unexpected synthetic API request: ${method} ${path} (${account})`);
  },
};

flushSync(() => createRoot(document.getElementById("root")).render(<SC02 ctx={ctx} back={() => {}} go={() => {}} />));
