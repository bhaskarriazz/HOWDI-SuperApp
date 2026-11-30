// SC01/EDU016/STU002 homework contract regression coverage.
//   node --test apps/customer/tests/howdi-school-homework.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isHomeworkCode, parseHomeworkCreateReceipt, parseHomeworkReviewReceipt,
  parseHomeworkSubmissions, parseHomeworkSubmitReceipt } from "../src/v8/zen/learn/schoolHomework.mjs";

const created = { code: "HW-ABC234", year: "2026-27", class: "Class 8", section: "A", subject: "MATH", title: "Worksheet 1", due_on: "2026-12-01" };
const expected = { year: created.year, class: created.class, section: created.section, subject: created.subject, title: created.title, due_on: created.due_on };

test("Homework create accepts only the exact server-confirmed assignment receipt", () => {
  assert.equal(isHomeworkCode(created.code), true);
  assert.deepEqual(parseHomeworkCreateReceipt(created, expected), created);
  for (const broken of [{ ...created, code: "HW-INVALID0" }, { ...created, year: "2025-26" }, { ...created, subject: "SCI" }, { ...created, title: "Different" }]) {
    assert.throws(() => parseHomeworkCreateReceipt(broken, expected), /response was incomplete/i);
  }
});

test("Homework submission list exposes student work and teacher feedback with strict row totals", () => {
  const raw = { homework: created.code, title: created.title, due_on: created.due_on, submitted: 2, students: 3, submissions: [
    { admission_no: "ADM-101", name: "Student One", status: "returned", late: false, body: "2x = 10", feedback: "Show each step", submitted_at: "2026-11-30T10:00:00.000Z" },
    { admission_no: "ADM-102", name: "Student Two", status: "submitted", late: true, body: "5 * 6 = 30", feedback: "", submitted_at: "2026-11-30T11:00:00.000Z" },
    { admission_no: "ADM-103", name: "Student Three", status: "not_submitted", late: false, body: null, feedback: "", submitted_at: null },
  ] };
  assert.deepEqual(parseHomeworkSubmissions(raw, created.code), raw);
  for (const broken of [
    { ...raw, homework: "HW-DEF234" }, { ...raw, submitted: 1 },
    { ...raw, due_on: "2026-02-30" },
    { ...raw, submissions: [...raw.submissions, raw.submissions[0]] },
    { ...raw, submissions: raw.submissions.map((row, i) => i ? row : { ...row, body: "x".repeat(2001) }) },
  ]) assert.throws(() => parseHomeworkSubmissions(broken, created.code), /response was incomplete/i);
});

test("Homework review and student submit require matching receipts", () => {
  assert.deepEqual(parseHomeworkReviewReceipt({ homework: created.code, student: "ADM-101", status: "returned" }, created.code, "ADM-101", "returned"),
    { homework: created.code, student: "ADM-101", status: "returned" });
  assert.throws(() => parseHomeworkReviewReceipt({ homework: created.code, student: "ADM-102", status: "returned" }, created.code, "ADM-101", "returned"), /response was incomplete/i);
  assert.deepEqual(parseHomeworkSubmitReceipt({ homework: created.code, status: "submitted", late: false, resubmitted: true }, created.code),
    { homework: created.code, status: "submitted", late: false, resubmitted: true });
  assert.throws(() => parseHomeworkSubmitReceipt({ homework: created.code, status: "returned", late: false, resubmitted: false }, created.code), /response was incomplete/i);
});

test("EDU016 uses the teacher-owned class fallback and surfaces submitted work before review", async () => {
  const ui = await readFile(new URL("../src/v8/zen/learn/SchoolMore.jsx", import.meta.url), "utf8");
  const backend = await readFile(new URL("../../../backend/school/school-academics.cjs", import.meta.url), "utf8");
  assert.match(ui, /api\.classes\(\)[\s\S]*api\.myClasses\(\)/);
  assert.match(ui, /Student work:/);
  assert.match(ui, /Teacher feedback:/);
  assert.match(ui, /parseHomeworkReviewReceipt/);
  assert.doesNotMatch(ui, /window\.prompt\("What should the student fix\?"\)/);
  assert.match(backend, /C\.need\(ctx, 'homework\.view'\)/);
  assert.match(backend, /C\.need\(ctx, 'homework\.manage'\)/);
});

// Mounted React regression with a synthetic API; this is not a real browser or signed-in acceptance.
test("EDU016 clears a code and review panel when the signed-in account changes", async () => {
  const { installDom, find } = await import("./lib/mini-dom.mjs");
  const { document } = installDom();
  document.body.classList = { add() {}, remove() {} };
  document.querySelector = () => null;
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { loadModule } = await import("./lib/load-jsx.mjs");
  const { EDU016 } = await loadModule("./src/v8/zen/learn/SchoolMore.jsx");
  const { act, createElement: h } = React;
  const calls = [];
  const accountContext = (account) => ({
    user: { full_name: `Synthetic ${account}` }, sessionBoundary: `homework-session-${account}`, authEpoch: `auth-${account}`,
    requireLogin() {},
    api(path, options = {}) {
      const headers = options.headers || {};
      calls.push({ account, path, headers, method: options.method || "GET" });
      if (path === "/api/v8/org/spaces") return Promise.resolve({ spaces: [{ code: `SCH-${account}`, kind: "school", name: `School ${account}` }] });
      if (path === "/api/v8/org/roles") return Promise.resolve({ effective_capabilities: ["homework.manage"] });
      if (path === "/api/v8/school/classes") return Promise.reject(Object.assign(new Error("Not allowed"), { status: 403, code: "NOT_ALLOWED" }));
      if (path === "/api/v8/school/me/classes") return Promise.resolve({ classes: [{ year: account === "A" ? "2026-27" : "2027-28", class: account === "A" ? "Class 8" : "Class 9", section: "A" }], subjects: [] });
      if (path === "/api/v8/school/homework/HW-ABC234/submissions") return Promise.resolve({
        homework: "HW-ABC234", title: `Account ${account} assignment`, due_on: "2026-12-01", submitted: 1, students: 1,
        submissions: [{ admission_no: `ADM-${account}`, name: `Student ${account}`, status: "submitted", late: false,
          body: `Private answer from account ${account}`, feedback: "", submitted_at: "2026-11-30T10:00:00Z" }],
      });
      return Promise.resolve({});
    },
  });
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const flush = () => act(async () => { for (let i = 0; i < 12; i += 1) await Promise.resolve(); });
  const render = async (ctx) => { await act(async () => { root.render(h(EDU016, { ctx, back() {}, go() {} })); }); await flush(); };
  try {
    await render(accountContext("A"));
    const input = find(container, (node) => node.nodeType === 1 && node.tagName === "INPUT" && node.getAttribute("aria-label") === "Homework code");
    assert.ok(input, "the manager can open the code-based review panel");
    const setValue = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), "value").set;
    const propsKey = Reflect.ownKeys(input).find((key) => typeof key === "string" && key.startsWith("__reactProps$"));
    assert.ok(propsKey && typeof input[propsKey].onChange === "function", "the mounted code field has its React change handler");
    await act(async () => { setValue.call(input, "HW-ABC234"); input[propsKey].onChange({ target: input }); });
    await flush();
    assert.equal(input.value, "HW-ABC234", "the entered homework code is retained by the controlled field");
    const seeButton = find(container, (node) => node.nodeType === 1 && node.tagName === "BUTTON" && node.textContent.trim() === "See submissions");
    assert.ok(seeButton, "the code-based review action is present");
    assert.equal(seeButton.getAttribute("disabled"), null, `the review action is enabled (attributes: ${seeButton.outerHTML})`);
    let form = input;
    while (form && form.tagName !== "FORM") form = form.parentNode;
    assert.ok(form, "the homework-code form is on screen");
    const formPropsKey = Reflect.ownKeys(form).find((key) => typeof key === "string" && key.startsWith("__reactProps$"));
    assert.ok(formPropsKey && typeof form[formPropsKey].onSubmit === "function", "the mounted code form has its React submit handler");
    await act(async () => { form[formPropsKey].onSubmit({ preventDefault() {}, target: form }); });
    await flush();
    assert.equal(calls.filter((call) => call.path.includes("HW-ABC234/submissions")).length, 1, "opening the code triggers exactly one scoped submissions read");
    assert.match(container.textContent, /Private answer from account A/, "the account A review panel loaded its own submission");

    await render(accountContext("B"));
    const newInput = find(container, (node) => node.nodeType === 1 && node.tagName === "INPUT" && node.getAttribute("aria-label") === "Homework code");
    assert.ok(newInput, "the account B homework screen is ready");
    assert.equal(newInput.value, "", "the account A homework code is cleared after the session boundary changes");
    assert.doesNotMatch(container.textContent, /Private answer from account A|Account A assignment/, "the account A review panel is removed");
    assert.equal(calls.some((call) => call.account === "B" && call.path.includes("HW-ABC234")), false, "the previous account's code is never queried in account B");
    assert.equal(calls.some((call) => call.account === "B" && call.path === "/api/v8/school/homework"), false, "homework.manage alone does not trigger the restricted listing route");
    assert.ok(calls.filter((call) => call.account === "B" && call.path.startsWith("/api/v8/school/")).every((call) => call.headers["X-HOWDI-Space"] === "SCH-B"), "account B's School calls use its selected School header");
  } finally {
    await act(async () => { root.unmount(); document.body.removeChild(container); });
  }
});
