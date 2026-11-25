import { useId, useRef, useState } from "react";
import { publishingFields, updateManagedPost } from "./scheduledPublishing.mjs";

export function PublishingFields({ mode, localTime, onModeChange, onTimeChange, disabled }) {
  const note = useId();
  return <>
    <label>Status<select value={mode} disabled={disabled} onChange={(event) => onModeChange(event.target.value)}>
      <option value="PUBLISHED">Publish now</option>
      <option value="DRAFT">Save draft</option>
      <option value="SCHEDULED">Save schedule</option>
    </select></label>
    {mode === "SCHEDULED" && <label>Schedule date and time
      <input type="datetime-local" required value={localTime} disabled={disabled} aria-describedby={note}
        onChange={(event) => {
          onTimeChange(event.target.value);
          try { publishingFields(mode, event.target.value); event.target.setCustomValidity(""); }
          catch (error) { event.target.setCustomValidity(error.message); }
        }} />
      <small id={note}>Uses your device time zone. Automatic publication has not been verified.</small>
    </label>}
  </>;
}

// Mount inside the existing owner-only Post Manager row, keyed by account
// session and post. The parent refreshes its list after a confirmed mutation.
export function ManagedPostActions({ post, api, isCurrentSession, onChanged }) {
  const [action, setAction] = useState(null);
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const current = useRef(isCurrentSession);
  current.current = isCurrentSession;

  async function save() {
    if (pending.current || !current.current?.()) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await updateManagedPost(api, post, action, content);
      if (!current.current?.()) return;
      setAction(null);
      // Refresh rather than replacing the row: edit responses omit schedule metadata.
      onChanged?.(result);
    } catch {
      if (current.current?.()) setError("HOWDI could not confirm the change. Refresh the list before trying again.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  if (!post?.is_mine || !["DRAFT", "SCHEDULED"].includes(post.post_status) || post.post_type === "ARTICLE") return null;
  return <div>
    {error && <p role="alert">{error}</p>}
    {!action && <>
      <button type="button" onClick={() => { setContent(post.content ?? ""); setAction("edit"); setError(""); }}>Edit text</button>
      <button type="button" onClick={() => { setAction("delete"); setError(""); }}>Delete {post.post_status === "DRAFT" ? "draft" : "post"}</button>
      {post.post_status === "SCHEDULED" && <small>Rescheduling is unavailable.</small>}
    </>}
    {action === "edit" && <label>Post text<textarea value={content} maxLength={10000} disabled={busy}
      onChange={(event) => setContent(event.target.value)} /></label>}
    {action === "delete" && <p>This deletes the post from Connect. It will also be removed if it has already become visible.</p>}
    {action && <>
      <button type="button" disabled={busy} onClick={save}>{action === "delete" ? "Confirm deletion" : "Save text"}</button>
      <button type="button" disabled={busy} onClick={() => { setAction(null); setError(""); }}>Back</button>
    </>}
  </div>;
}
