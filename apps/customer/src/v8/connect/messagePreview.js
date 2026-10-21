// Conversation-list preview text (C11). Pure; never invents delivery/read/online state.
const LABEL = { IMAGE: "Photo", VIDEO: "Video", DOCUMENT: "Document", LINK: "Link" };
export function previewOf(c) {
  if (!c) return "";
  if (c.last_message_gone) return "Message deleted";
  const t = String(c.last_message || "").trim();
  if (t) return t;
  const a = LABEL[String(c.last_attachment_type || "").toUpperCase()];
  if (a) return a;
  return c.public_username ? `@${c.public_username}` : "Start chatting";
}
