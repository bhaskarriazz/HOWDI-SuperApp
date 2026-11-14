// HOWDI Workspace Launcher Tests — Bounded Role Resolution
import assert from "node:assert/strict";
import {
  KNOWN_OPERATIONAL_ROLES,
  normalizeRoleCode,
  extractOperationalRoles,
  resolveWorkspaceItems,
} from "../src/components/howdiWorkspaceLauncher.js";

let pass = 0;
const t = (name, fn) => {
  fn();
  pass += 1;
  console.log("ok -", name);
};

t("operational roles contains exactly the 4 authorized roles", () => {
  assert.deepEqual(KNOWN_OPERATIONAL_ROLES, ["VENDOR", "WORKER", "TEACHER", "CREATOR"]);
});

t("normalizes various role formats correctly", () => {
  assert.equal(normalizeRoleCode("Vendor"), "VENDOR");
  assert.equal(normalizeRoleCode("seller"), "VENDOR");
  assert.equal(normalizeRoleCode("worker"), "WORKER");
  assert.equal(normalizeRoleCode("helper"), "WORKER");
  assert.equal(normalizeRoleCode("Teacher"), "TEACHER");
  assert.equal(normalizeRoleCode("tutor"), "TEACHER");
  assert.equal(normalizeRoleCode("creator"), "CREATOR");
  assert.equal(normalizeRoleCode("influencer"), "CREATOR");
  assert.equal(normalizeRoleCode("customer"), "CUSTOMER");
  assert.equal(normalizeRoleCode({ code: "VENDOR" }), "VENDOR");
  assert.equal(normalizeRoleCode({ name: "Worker" }), "WORKER");
});

t("invariant: does not infer School/Organisation administrative tools from labels", () => {
  assert.equal(normalizeRoleCode("School"), "SCHOOL");
  assert.equal(normalizeRoleCode("Organisation"), "ORGANISATION");
  assert.equal(normalizeRoleCode("Admin"), "ADMIN");
  const extracted = extractOperationalRoles([
    { code: "SCHOOL", status: "ACTIVE" },
    { code: "ORGANISATION", status: "ACTIVE" },
    { code: "ADMIN", status: "ACTIVE" },
  ]);
  assert.deepEqual(extracted, []);
});

t("extractOperationalRoles filters out customer and non-operational roles", () => {
  const roles = [
    { code: "CUSTOMER", status: "ACTIVE" },
    { code: "UNKNOWN", status: "ACTIVE" },
    { code: "VENDOR", status: "PENDING" },
    "VENDOR", // A label without server status is not authority.
    null,
  ];
  assert.deepEqual(extractOperationalRoles(roles), []);
});

t("only ACTIVE role records expose operational workspaces", () => {
  const roles = [
    { code: "VENDOR", status: "ACTIVE" },
    { code: "WORKER", status: "SUBMITTED" },
    { code: "TEACHER", status: "PENDING" },
    { code: "CREATOR", status: "ACTIVE" },
    { code: "SCHOOL_ADMIN", status: "ACTIVE" },
  ];
  assert.deepEqual(extractOperationalRoles(roles), ["VENDOR", "CREATOR"]);
});

t("deduplicates multiple instances of the same role", () => {
  const roles = [
    { code: "VENDOR", status: "ACTIVE" },
    { code: "VENDOR", status: "ACTIVE" },
    { code: "WORKER", status: "ACTIVE" },
  ];
  assert.deepEqual(extractOperationalRoles(roles), ["VENDOR", "WORKER"]);
});

t("customer with only base role resolves to zero workspaces", () => {
  const items = resolveWorkspaceItems([{ code: "CUSTOMER", status: "ACTIVE" }]);
  assert.equal(items.length, 0);
});

t("resolves all 4 operational workspaces with valid keys and canonical targets", () => {
  const roles = ["VENDOR", "WORKER", "TEACHER", "CREATOR"].map((code) => ({ code, status: "ACTIVE" }));
  const items = resolveWorkspaceItems(roles, "en");
  assert.equal(items.length, 4);

  const vendor = items.find((i) => i.role === "VENDOR");
  assert.ok(vendor);
  assert.equal(vendor.key, "vendor-workspace");
  assert.equal(vendor.icon, "shop");
  assert.deepEqual(vendor.target, { pillar: "shop", view: "vendor" });
  assert.ok(vendor.title.includes("Vendor"));

  const worker = items.find((i) => i.role === "WORKER");
  assert.ok(worker);
  assert.equal(worker.key, "worker-workspace");
  assert.equal(worker.icon, "works");
  assert.deepEqual(worker.target, { pillar: "works", view: "console" });

  const teacher = items.find((i) => i.role === "TEACHER");
  assert.ok(teacher);
  assert.equal(teacher.key, "teacher-workspace");
  assert.equal(teacher.icon, "learn");
  assert.deepEqual(teacher.target, { pillar: "learn", view: "teach" });

  const creator = items.find((i) => i.role === "CREATOR");
  assert.ok(creator);
  assert.equal(creator.key, "creator-workspace");
  assert.equal(creator.icon, "camera");
  assert.deepEqual(creator.target, { pillar: "connect", view: "creator" });
});

t("provides localized Telugu copy when requested", () => {
  const vendor = [{ code: "VENDOR", status: "ACTIVE" }];
  const itemsEn = resolveWorkspaceItems(vendor, "en");
  const itemsTe = resolveWorkspaceItems(vendor, "te");
  assert.notEqual(itemsEn[0].title, itemsTe[0].title);
  assert.equal(itemsTe[0].title, "వెండర్ వర్క్‌స్పేస్");
  assert.equal(itemsTe[0].action, "స్టోర్‌ఫ్రంట్ తెరవండి");
});

console.log(`\nAll ${pass} workspace launcher tests passed.`);
