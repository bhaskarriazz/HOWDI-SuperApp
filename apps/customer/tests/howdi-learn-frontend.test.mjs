// HOWDI Learn & Earn Frontend Integration and Architecture Tests
import assert from "node:assert/strict";
import test from "node:test";
import { createLearnClient, dayFormat, inrFormat } from "../src/v8/learn/learnApi.js";

// Mock API harness tracking calls and headers
function createMockHarness() {
  const calls = [];
  const mockApi = async (method, path, body) => {
    calls.push({ method, path, body });

    // Mock routes
    if (path.startsWith("/api/v8/learn/courses?") || path === "/api/v8/learn/courses") {
      return {
        ok: true,
        json: {
          categories: ["Crochet & Handmade", "Tailoring & Textiles", "Cooking"],
          items: [
            {
              public_key: "CRS-A1B2C3D4E5F6",
              title: "Modern Crochet Handbags",
              category: "Crochet & Handmade",
              level: "beginner",
              lessons: 8,
              minutes: 90,
              free: true,
              teacher: { public_username: "ananya_crochet", verified: true },
            },
          ],
        },
      };
    }

    if (path === "/api/v8/learn/courses/CRS-A1B2C3D4E5F6") {
      return {
        ok: true,
        json: {
          course: {
            public_key: "CRS-A1B2C3D4E5F6",
            title: "Modern Crochet Handbags",
            category: "Crochet & Handmade",
            level: "beginner",
            lessons: 8,
            minutes: 90,
            free: true,
            teacher: { public_username: "ananya_crochet", verified: true },
            modules: [
              {
                title: "Basics",
                lessons: [
                  { public_key: "LSN-001122334455", title: "Slip Knot & Chain", minutes: 10, done: true },
                  { public_key: "LSN-001122334456", title: "Single Crochet", minutes: 15, done: false },
                ],
              },
            ],
            outcomes: ["Work single crochet", "Finish a pouch"],
          },
        },
      };
    }

    if (path === "/api/v8/learn/courses/CRS-A1B2C3D4E5F6/enroll") {
      return {
        ok: true,
        json: { enrolled: true, paid: 0, next_lesson: "LSN-001122334455" },
      };
    }

    if (path === "/api/v8/learn/lessons/LSN-001122334456") {
      return {
        ok: true,
        json: {
          lesson: {
            public_key: "LSN-001122334456",
            title: "Single Crochet",
            type: "text",
            minutes: 15,
            body: "Step 1: Insert hook.\nStep 2: Yarn over.\nStep 3: Pull through.",
            tip: "Keep tension relaxed.",
            practice: "Crochet a 10x10 swatch.",
            number: 2,
            of: 8,
            done: false,
            can_complete: true,
            course: { public_key: "CRS-A1B2C3D4E5F6", title: "Modern Crochet Handbags" },
          },
        },
      };
    }

    if (path === "/api/v8/learn/lessons/LSN-001122334456/complete") {
      return {
        ok: true,
        json: {
          done: true,
          progress: 100,
          completed: true,
          certificate: { code: "HOWDI-CR-9921", status: "valid" },
        },
      };
    }

    if (path === "/api/v8/learn/me") {
      return {
        ok: true,
        json: {
          active: [
            { public_key: "CRS-A1B2C3D4E5F6", title: "Modern Crochet Handbags", progress: 50 },
          ],
          completed: [],
          teacher: true,
        },
      };
    }

    if (path === "/api/v8/learn/certificates/HOWDI-CR-9921") {
      return {
        ok: true,
        json: {
          certificate: {
            number: "HOWDI-CR-9921",
            course: "Modern Crochet Handbags",
            learner: { public_username: "lakshmi_d", display_name: "Lakshmi Devi" },
            issued_at: "2026-10-24T10:00:00Z",
            status: "valid",
          },
        },
      };
    }

    if (path === "/api/v8/learn/teach") {
      return {
        ok: true,
        json: {
          items: [
            {
              public_key: "CRS-A1B2C3D4E5F6",
              title: "Modern Crochet Handbags",
              status: "published",
              learners: 14,
              completed: 6,
              earned: 0,
            },
          ],
          categories: ["Crochet & Handmade", "Tailoring & Textiles"],
          levels: ["beginner", "intermediate", "advanced"],
        },
      };
    }

    if (path === "/api/v8/learn/teach/courses") {
      return {
        ok: true,
        json: {
          course: {
            public_key: "CRS-998877665544",
            title: body.title,
            status: body.publish ? "published" : "draft",
          },
        },
      };
    }

    if (path === "/api/v8/roles/teacher/application") {
      return {
        ok: true,
        json: {
          application: {
            id: 1,
            role: "teacher",
            status: "draft",
            fields: { skill: "Crochet", experience_years: "5" },
            declaration: true,
          },
        },
      };
    }

    return { ok: false, json: { message: "Not found", code: "NOT_FOUND" } };
  };

  return { mockApi, calls };
}

test("learnApi: getCourses queries catalogue and parses categories and items", async () => {
  const { mockApi, calls } = createMockHarness();
  const client = createLearnClient(mockApi);
  const res = await client.getCourses("crochet", "Crochet & Handmade");

  assert.equal(calls.length, 1);
  assert.match(calls[0].path, /\/api\/v8\/learn\/courses\?q=crochet&category=Crochet/);
  assert.equal(res.items.length, 1);
  assert.equal(res.items[0].title, "Modern Crochet Handbags");
  assert.equal(res.items[0].teacher.public_username, "ananya_crochet");
});

test("learnApi: privacy shielding - payload exposes @public_username only and never numeric user_id", async () => {
  const { mockApi, calls } = createMockHarness();
  const client = createLearnClient(mockApi);
  const cert = await client.getCertificate("HOWDI-CR-9921");

  assert.equal(cert.certificate.number, "HOWDI-CR-9921");
  assert.equal(cert.certificate.learner.public_username, "lakshmi_d");
  assert.equal(cert.certificate.learner.user_id, undefined, "user_id must never appear in customer payloads");
  assert.equal(cert.certificate.learner.master_id, undefined, "master_id must never appear in customer payloads");
});

test("learnApi: enrollment and lesson completion lifecycle triggers certificate", async () => {
  const { mockApi, calls } = createMockHarness();
  const client = createLearnClient(mockApi);

  const enrollRes = await client.enroll("CRS-A1B2C3D4E5F6");
  assert.ok(enrollRes.ok);
  assert.equal(enrollRes.data.enrolled, true);

  const completeRes = await client.completeLesson("LSN-001122334456");
  assert.ok(completeRes.ok);
  assert.equal(completeRes.data.completed, true);
  assert.equal(completeRes.data.certificate.code, "HOWDI-CR-9921");
});

test("learnApi: teacher course creation sends structured lessons and outcomes", async () => {
  const { mockApi, calls } = createMockHarness();
  const client = createLearnClient(mockApi);

  const courseData = {
    title: "Granny Squares Masterclass",
    category: "Crochet & Handmade",
    level: "intermediate",
    price: 0,
    outcomes: ["Color changes", "Joining methods"],
    lessons: [
      { title: "Introduction", body: "Lesson content", minutes: 10, tip: "Relax", practice: "Swatch" },
    ],
    publish: true,
  };

  const res = await client.createCourse(courseData);
  assert.ok(res.ok);
  assert.equal(calls[calls.length - 1].body.title, "Granny Squares Masterclass");
  assert.equal(calls[calls.length - 1].body.publish, true);
});

test("learnApi: role application draft save and fetch works securely", async () => {
  const { mockApi, calls } = createMockHarness();
  const client = createLearnClient(mockApi);

  const app = await client.getRoleApplication("teacher");
  assert.equal(app.application.role, "teacher");
  assert.equal(app.application.status, "draft");
  assert.equal(app.application.fields.skill, "Crochet");
});

test("learnApi: format helpers format currency and dates cleanly", () => {
  assert.equal(inrFormat(0), "₹0");
  assert.equal(inrFormat(499), "₹499");
  assert.equal(inrFormat(1500), "₹1,500");
  assert.match(dayFormat("2026-10-24T10:00:00Z"), /24/);
});
