// Mounted EDU016/INS003/STU007 fixture. All school API responses are synthetic.
import React from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { EDU016, INS003, STU007 } from "../../src/v8/zen/learn/SchoolMore.jsx";
import "../../src/v8/zen/zen-kit.css";

const params = new URLSearchParams(window.location.search);
const screen = params.get("screen") || "EDU016";
const duplicate = params.get("duplicate") !== "0";
const permission = params.get("permission") || "restricted";
const years = duplicate ? ["2026-27", "2025-26"] : ["2026-27"];
const calls = { homeworkReads: [], homeworkWrites: [], timetableReads: [], noteReads: [], noteWrites: [], noteWithdrawals: [] };
window.__teacherToolCalls = calls;

const ctx = {
  user: { public_username: "teacher-example", display_name: "Teacher Example" },
  sessionBoundary: "synthetic-teacher-session",
  authEpoch: 1,
  api: async (path, options = {}) => {
    const method = options.method || "GET";
    if (path === "/api/v8/org/spaces") return { spaces: [{ code: "SCH-SYNTHETIC", name: "Synthetic School", kind: "school", ...(permission === "narrow" ? { self_capabilities: ["homework.view", "homework.manage"] } : {}) }] };
    if (path === "/api/v8/org/roles") {
      if (permission === "restricted" || permission === "narrow") throw Object.assign(new Error("Not allowed"), { status: 403, code: "NOT_ALLOWED" });
      const capabilities = permission === "manager" ? ["members.view", "homework.view", "homework.manage"] : ["members.view", "homework.view"];
      return { roles: [{ code: "teacher", capabilities }], you: ["teacher"] };
    }
    if (path === "/api/v8/school/classes") {
      if (permission === "restricted" || permission === "narrow") throw Object.assign(new Error("Not allowed"), { status: 403, code: "NOT_ALLOWED" });
      return { year: "2026-27", classes: [{ label: "Class 8", sections: [{ name: "A" }] }] };
    }
    if (path.startsWith("/api/v8/school/subjects")) {
      if (permission === "restricted" || permission === "narrow") throw Object.assign(new Error("Not allowed"), { status: 403, code: "NOT_ALLOWED" });
      const year = new URL(path, window.location.origin).searchParams.get("year");
      return { year, subjects: [{ code: "MATH", name: "Mathematics" }] };
    }
    if (path === "/api/v8/school/me/classes") return {
      classes: years.map(year => ({ class: "Class 8", section: "A", year, is_class_teacher: true, students: 1 })),
      // Synthetic server contract: year and section are explicit. Legacy unscoped rows remain rejected by the UI.
      subjects: permission === "narrow" ? years.map(year => ({ year, class: "Class 8", section: "A", subject: "MATH" })) : [{ class: "Class 8", section: "A", subject: "MATH" }],
    };
    if (path.startsWith("/api/v8/school/homework?") && method === "GET") {
      const query = new URL(path, window.location.origin).searchParams;
      const row = { year: query.get("year"), class: query.get("class"), section: query.get("section") };
      calls.homeworkReads.push(row);
      return { year: row.year, class: row.class, section: row.section, homework: [] };
    }
    if (path === "/api/v8/school/homework" && method === "POST") {
      calls.homeworkWrites.push(structuredClone(options.body));
      return { ...options.body, code: "HW-SYNTHETIC", year: options.body.year };
    }
    if (path.startsWith("/api/v8/school/timetable?") && method === "GET") {
      const query = new URL(path, window.location.origin).searchParams;
      const row = { year: query.get("year"), class: query.get("class"), section: query.get("section") };
      calls.timetableReads.push(row);
      return { ...row, slots: [] };
    }
    if (path.startsWith("/api/v8/school/notes?") && method === "GET") {
      const query = new URL(path, window.location.origin).searchParams;
      const row = { year: query.get("year"), class: query.get("class"), section: query.get("section") };
      calls.noteReads.push(row);
      return { ...row, notes: [{ code: "NOTE-SYNTHETIC", title: "Read-only example", body: "Synthetic note body.", subject_name: "Mathematics", kind: "notes", can_withdraw: ["1", "malformed", "denied"].includes(params.get("withdraw")) }] };
    }
    if (path === "/api/v8/school/notes/NOTE-SYNTHETIC/withdraw" && method === "POST") {
      calls.noteWithdrawals.push(path);
      if (params.get("withdraw") === "malformed") return {};
      if (params.get("withdraw") === "denied") throw Object.assign(new Error("Not allowed"), { status: 403, code: "NOT_ALLOWED" });
      return { code: "NOTE-SYNTHETIC", status: "withdrawn" };
    }
    if (path === "/api/v8/school/notes" && method === "POST") {
      calls.noteWrites.push(structuredClone(options.body));
      return { code: "NOTE-SYNTHETIC", year: options.body.year, class: options.body.class, section: options.body.section, subject: options.body.subject, title: options.body.title, kind: options.body.kind };
    }
    throw new Error(`Unexpected synthetic API request: ${method} ${path}`);
  },
};

const props = { ctx, back: () => {}, go: () => {}, params: {} };
const component = screen === "INS003" ? <INS003 {...props} /> : screen === "STU007" ? <STU007 {...props} /> : <EDU016 {...props} />;
flushSync(() => createRoot(document.getElementById("root")).render(component));
