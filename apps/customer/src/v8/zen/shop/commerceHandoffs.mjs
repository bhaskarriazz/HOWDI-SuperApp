import { moduleSessionReady } from "../sessionRequest.mjs";

// Only public handles cross the domain boundary. The server checks the native
// session, blocks/contact permissions and conversation membership.
export function commerceHandle(value) {
  const handle = String(value || "").trim().replace(/^@/, "").toLowerCase();
  return /^[a-z][a-z0-9._-]{2,29}$/.test(handle) ? handle : null;
}
const current = (ctx) => {
  if (!moduleSessionReady(ctx) || !ctx.user) throw new Error("Your session changed. Open this screen again before sending.");
};
export async function sendCommerceMessage(ctx, username, text, subject = "") {
  const handle = commerceHandle(username), message = String(text || "").trim();
  if (!handle) throw new Error("This account has no public messaging handle available.");
  if (!message || message.length > 1000) throw new Error("Enter a message of up to 1,000 characters.");
  current(ctx);
  const started = await ctx.api(`/api/connect/conversations/username/${encodeURIComponent(handle)}/start`, { method: "POST", body: {} });
  current(ctx);
  const id = started?.conversation_id;
  if (!id) throw new Error("The conversation was not confirmed. Your message was not sent.");
  const label = String(subject || "").trim().slice(0, 180);
  await ctx.api(`/api/connect/conversations/${encodeURIComponent(id)}/messages`, { method: "POST", body: { messageText: label ? `${message}\n\n(${label})` : message } });
  current(ctx);
  return { username: handle, conversationId: id };
}
// Existing hosts open the inbox; Gemini may consume this typed payload to focus
// the already-created conversation without creating a second messaging store.
export function openCommerceMessages(ctx, target) {
  current(ctx);
  if (typeof ctx.openConversation === "function") return ctx.openConversation(target);
  return ctx.openArea?.("connect", "messages", { conversationId: target?.conversationId, username: commerceHandle(target?.username) });
}
