// Ask-the-teacher (L03): pure helpers. The message goes through the existing Connect messaging API, so membership,
// block and contact-permission rules are enforced by the server — nothing is simulated here.
export const MAX_Q = 600;
export function materialsOf(course) {
  const raw = Array.isArray(course?.materials) ? course.materials : [];
  return raw.map((m) => (typeof m === "string" ? m : m && typeof m === "object" ? m.name || m.title || m.label || "" : "")).map((t) => String(t).trim().slice(0, 80)).filter(Boolean).slice(0, 12);
}
export const teacherHandle = (course) => (course && !course.by_howdi && course.teacher?.public_username && /^[A-Za-z0-9._]{3,30}$/.test(course.teacher.public_username) ? course.teacher.public_username : null);
export const questionBody = (text, lesson, course) => {
  const q = String(text || "").trim().slice(0, MAX_Q); if (!q) return null;
  const ctx = [course?.title && `Course: ${course.title}`, lesson?.number && lesson?.title && `Lesson ${lesson.number}: ${lesson.title}`].filter(Boolean).join(" · ");
  return { messageText: ctx ? `${q}\n\n(${ctx})` : q };
};
export const sendErrorText = (e) => {
  const s = Number(e?.status);
  if (s === 401) return "Sign in to message your teacher.";
  if (s === 403) return "This teacher isn't accepting new messages from you right now.";
  if (s === 404) return "We couldn't find this teacher.";
  return "Your message didn't send. Nothing was lost — try again.";
};
// Starts (or reuses) the direct chat by @handle, then sends. Returns the conversation id.
export async function sendQuestion(api, handle, body) {
  const started = await api(`/api/connect/conversations/username/${encodeURIComponent(handle)}/start`, { method: "POST", body: {} });
  const id = started?.conversation_id; if (!id) throw Object.assign(new Error("no conversation"), { status: 0 });
  await api(`/api/connect/conversations/${id}/messages`, { method: "POST", body });
  return id;
}
