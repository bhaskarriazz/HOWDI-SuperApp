// HOWDI Learn & Earn API client
// Encapsulates session-bound /api/v8/learn/*, /api/v8/roles/* and /api/v8/school/* calls.
// Strict identity compliance: Never sends or expects numeric database IDs; uses public keys and @usernames only.

export function createLearnClient(api) {
  return {
    // ---------------- Learner endpoints ----------------
    async getCourses(q = "", category = "") {
      const qs = new URLSearchParams();
      if (q) qs.set("q", q);
      if (category) qs.set("category", category);
      const query = qs.toString() ? `?${qs.toString()}` : "";
      const r = await api("GET", `/api/v8/learn/courses${query}`);
      return r.ok ? r.json : { categories: [], items: [], error: r.json?.message };
    },

    async getCourse(code) {
      const r = await api("GET", `/api/v8/learn/courses/${code}`);
      return r.ok ? r.json : { course: null, error: r.json?.message, code: r.json?.code };
    },

    async enroll(code, { pin = null, idemKey = null } = {}) {
      const body = {};
      if (pin) body.pin = pin;
      if (idemKey) body.idem_key = idemKey;
      const r = await api("POST", `/api/v8/learn/courses/${code}/enroll`, body);
      return r.ok ? { ok: true, data: r.json } : { ok: false, error: r.json?.message, code: r.json?.code };
    },

    async getLesson(code) {
      const r = await api("GET", `/api/v8/learn/lessons/${code}`);
      return r.ok ? r.json : { lesson: null, error: r.json?.message, code: r.json?.code };
    },

    async completeLesson(code) {
      const r = await api("POST", `/api/v8/learn/lessons/${code}/complete`);
      return r.ok ? { ok: true, data: r.json } : { ok: false, error: r.json?.message, code: r.json?.code };
    },

    async getMyLearning() {
      const r = await api("GET", "/api/v8/learn/me");
      return r.ok ? r.json : { active: [], completed: [], teacher: false, error: r.json?.message };
    },

    async getCertificate(code) {
      const r = await api("GET", `/api/v8/learn/certificates/${code}`);
      return r.ok ? r.json : { certificate: null, error: r.json?.message };
    },

    async getCourseWork(courseCode) {
      try {
        const r = await api("GET", `/api/v8/learn/courses/${courseCode}/work`);
        return r.ok ? r.json : { tasks: [], work: [] };
      } catch {
        return { tasks: [], work: [] };
      }
    },

    async submitWork(courseCode, body) {
      try {
        const r = await api("POST", `/api/v8/learn/courses/${courseCode}/work`, body);
        return r.ok ? { ok: true, data: r.json } : { ok: false, error: r.json?.message };
      } catch (e) {
        return { ok: false, error: e.message || "Failed to submit work" };
      }
    },

    // ---------------- Teacher endpoints ----------------
    async getTeacherCourses() {
      const r = await api("GET", "/api/v8/learn/teach");
      return r.ok ? r.json : { items: [], categories: [], levels: [], error: r.json?.message, code: r.json?.code };
    },

    async createCourse(courseData) {
      const r = await api("POST", "/api/v8/learn/teach/courses", courseData);
      return r.ok ? { ok: true, data: r.json } : { ok: false, error: r.json?.message, code: r.json?.code };
    },

    async getTeacherCourseDetails(code) {
      const r = await api("GET", `/api/v8/learn/teach/courses/${code}`);
      return r.ok ? r.json : { course: null, learners: [], error: r.json?.message };
    },

    async setCoursePublish(code, publish) {
      const action = publish ? "publish" : "unpublish";
      const r = await api("POST", `/api/v8/learn/teach/courses/${code}/${action}`);
      return r.ok ? { ok: true, status: r.json?.status } : { ok: false, error: r.json?.message };
    },

    async getTeacherLearnerWork(courseCode) {
      try {
        const r = await api("GET", `/api/v8/learn/teach/courses/${courseCode}/work`);
        return r.ok ? r.json : { work: [] };
      } catch {
        return { work: [] };
      }
    },

    async reviewLearnerWork(body) {
      try {
        const r = await api("POST", "/api/v8/learn/teach/work/review", body);
        return r.ok ? { ok: true, data: r.json } : { ok: false, error: r.json?.message };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    },

    async getTeacherDoubts(status = "open") {
      try {
        const r = await api("GET", `/api/v8/learn/teach/doubts?status=${encodeURIComponent(status)}`);
        return r.ok ? r.json : { doubts: [] };
      } catch {
        return { doubts: [] };
      }
    },

    async replyTeacherDoubt(code, text) {
      try {
        const r = await api("POST", `/api/v8/learn/teach/doubts/${code}/reply`, { body: text });
        return r.ok ? { ok: true } : { ok: false, error: r.json?.message };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    },

    // ---------------- Role Applications ----------------
    async getRoleApplication(role) {
      const r = await api("GET", `/api/v8/roles/${role}/application`);
      return r.ok ? r.json : { application: null, form: null, error: r.json?.message };
    },

    async saveRoleApplication(role, fields, declaration) {
      const r = await api("PUT", `/api/v8/roles/${role}/application`, { ...fields, declaration });
      return r.ok ? { ok: true, data: r.json } : { ok: false, error: r.json?.message };
    },

    async submitRoleApplication(role) {
      const r = await api("POST", `/api/v8/roles/${role}/application/submit`);
      return r.ok ? { ok: true, data: r.json } : { ok: false, error: r.json?.message };
    },

    // ---------------- School OS endpoints ----------------
    async getSchoolOverview() {
      try {
        const r = await api("GET", "/api/v8/school/overview");
        return r.ok ? r.json : null;
      } catch {
        return null;
      }
    },

    async getSchoolClasses() {
      try {
        const r = await api("GET", "/api/v8/school/classes");
        return r.ok ? r.json : { classes: [] };
      } catch {
        return { classes: [] };
      }
    },

    async setSchoolClassTeacher(body) {
      try {
        const r = await api("POST", "/api/v8/school/sections/class-teacher", body);
        return r.ok ? { ok: true, data: r.json } : { ok: false, error: r.json?.message };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    },

    async assignSchoolSubjectTeacher(body) {
      try {
        const r = await api("POST", "/api/v8/school/subjects/teacher", body);
        return r.ok ? { ok: true, data: r.json } : { ok: false, error: r.json?.message };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    },
  };
}

export const dayFormat = (iso) => (iso ? new Date(iso).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" }) : "");
export const inrFormat = (n) => (n == null ? "₹0" : `₹${Math.round(Number(n)).toLocaleString("en-IN")}`);
