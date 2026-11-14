import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORK_DIR = path.resolve(__dirname, "../src/v8/zen/work");

test("W10 Worker desk wires availability management to authorized endpoints", () => {
  const workerSrc = fs.readFileSync(path.join(WORK_DIR, "ZenWorkWorker.jsx"), "utf8");

  assert.ok(
    workerSrc.includes('${API}/worker/hours'),
    "W10 must query and update working hours at ${API}/worker/hours"
  );
  assert.ok(
    workerSrc.includes('${API}/worker/status'),
    "W10 must toggle availability status at ${API}/worker/status"
  );
  assert.ok(
    workerSrc.includes("Working hours & slots"),
    "W10 must display the Working hours & slots card"
  );
  assert.ok(
    workerSrc.includes("Set working hours"),
    "W10 must have a sheet to configure working hours and slots"
  );
  assert.ok(
    workerSrc.includes("Save working hours"),
    "W10 must allow saving configured working hours"
  );
});

test("W10 Worker desk maintains portfolio section in read-only / coming-soon preview state without upload calls", () => {
  const workerSrc = fs.readFileSync(path.join(WORK_DIR, "ZenWorkWorker.jsx"), "utf8");

  assert.ok(
    workerSrc.includes("Work portfolio"),
    "W10 must include a Work portfolio section"
  );
  assert.ok(
    workerSrc.includes("Coming soon"),
    "W10 portfolio section must be in a Coming soon preview state"
  );
  assert.ok(
    !workerSrc.includes("/api/v8/studio/portfolio"),
    "W10 must NOT call /api/v8/studio/portfolio because media storage/identity is blocked"
  );
  assert.ok(
    !workerSrc.includes("portfolio_add"),
    "W10 must not expose portfolio upload sheet"
  );
});

test("Customer-to-worker booking lifecycle covers all state transitions", () => {
  const bookSrc = fs.readFileSync(path.join(WORK_DIR, "ZenWorkBook.jsx"), "utf8");
  const workerSrc = fs.readFileSync(path.join(WORK_DIR, "ZenWorkWorker.jsx"), "utf8");
  const sharedSrc = fs.readFileSync(path.join(WORK_DIR, "work-shared.jsx"), "utf8");

  const expectedStates = [
    "requested",
    "accepted",
    "confirmed",
    "en_route",
    "arrived",
    "in_progress",
    "completed",
    "closed",
  ];

  for (const st of expectedStates) {
    assert.ok(
      sharedSrc.includes(st),
      `work-shared must map state "${st}"`
    );
  }

  // W11 job card must handle transitions
  assert.ok(workerSrc.includes('stage: "en_route"'), "W11 must support en_route transition");
  assert.ok(workerSrc.includes('stage: "arrived"'), "W11 must support arrived transition");
  assert.ok(workerSrc.includes('sub === "pin"'), "W11 must verify PIN to start job");
  assert.ok(workerSrc.includes('"complete"'), "W11 must allow worker to complete job");

  // W04 & W07 customer confirmation
  assert.ok(bookSrc.includes('"consent"'), "W04 must support customer consent step");
  assert.ok(bookSrc.includes('"confirm"'), "W07 must support customer confirming job completion");
});
