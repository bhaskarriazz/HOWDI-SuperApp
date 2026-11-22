import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { answerFaq, FAQS, findFaqs, HELP_CONTENT_VERSION, HELP_TOPICS } from "../src/v8/zen/help-company/helpContent.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/v8/zen/help-company");
const source = fs.readFileSync(path.join(root, "HelpCompany.jsx"), "utf8");

test("Q-012-E registers all seven additive exports without shared-shell mounting", () => {
  for (const id of ["EXT0115", "EXT0116", "EXT0117", "EXT0118", "EXT0119", "EXT0120", "EXT0121"]) assert.match(source, new RegExp(`export function ${id}\\b`));
  assert.match(source, /HELP_COMPANY_SCREENS = \{ EXT0115, EXT0116, EXT0117, EXT0118, EXT0119, EXT0120, EXT0121 \}/);
  const appShell = fs.readFileSync(path.resolve(root, "../../../App.jsx"), "utf8");
  assert.doesNotMatch(appShell, /help-company\/HelpCompany/);
});

test("FAQ corpus is versioned, sourced, searchable, and deterministic", () => {
  assert.equal(HELP_CONTENT_VERSION, "2026-11-22.1");
  assert.ok(FAQS.length >= 8);
  assert.ok(FAQS.every((f) => f.id && f.topic && f.q && f.a && f.source));
  assert.ok(HELP_TOPICS.includes("Shop") && HELP_TOPICS.includes("Learn") && HELP_TOPICS.includes("Payments"));
  assert.equal(findFaqs({ query: "refund", topic: "Payments" }).some((f) => f.id === "refund"), true);
  assert.equal(findFaqs({ query: "nothing matches this" }).length, 0);
  assert.equal(answerFaq("Can I pay for an order in HOWDI right now?")?.id, "shop-payment");
  assert.equal(answerFaq("a question with no reviewed answer"), null);
});

test("Contact and guided help never claim delivery or invoke storage/network/provider calls", () => {
  assert.match(source, /Contact service is not connected\. Your message was not sent or stored\./);
  assert.match(source, /This is not a live AI model/);
  assert.match(source, /No provider or server receives it/);
  assert.doesNotMatch(source, /fetch\s*\(|localStorage|sessionStorage|XMLHttpRequest|sparkChat|\/api\//);
  assert.match(source, /aria-live="polite"/);
  assert.match(source, /aria-invalid/);
});

test("Privacy, careers and about pages use explicit non-authoritative states", () => {
  assert.match(source, /DRAFT — legal and founder approval required/);
  assert.match(source, /No verified openings published/);
  assert.match(source, /does not collect CVs or expressions of interest/);
  assert.match(source, /makes no claims about them/);
  assert.match(source, /RETENTION-POLICY-FRAMEWORK\.md/);
});
