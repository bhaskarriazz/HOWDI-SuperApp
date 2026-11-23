import { useEffect, useMemo, useRef, useState } from "react";
import "./founder-story-workflow.css";

const PUBLIC_NAME = (entry) => {
  const handle = String(entry?.public_username || entry?.username || "").replace(/^@/, "");
  return handle ? `@${handle}` : String(entry?.name || "HOWDI member");
};

/**
 * Desktop/tablet Story creation frame. The host provides the existing
 * StoryCreateV2 editor as `editor` and authenticated, contract-backed Quick
 * Send callbacks. This component owns layout and destination confirmation;
 * it never publishes media or invents a successful result by itself.
 */
export default function FounderStoryWorkflow({
  mode: initialMode = "quick",
  media: suppliedMedia = null,
  recipients = [],
  groups = [],
  editor = null,
  editorTools = [],
  onPickMedia,
  onQuickSend,
  onSaveDraft,
  onCancel,
  onModeChange,
  onEditorTool,
  storyAudience = "Everyone",
  onStoryAudienceChange,
  theme = "light",
  sessionReady = false,
}) {
  const [mode, setMode] = useState(initialMode);
  const [localMedia, setLocalMedia] = useState(null);
  const [destination, setDestination] = useState("story");
  const [recipient, setRecipient] = useState("");
  const [recipientConfirmed, setRecipientConfirmed] = useState(false);
  const [audience, setAudience] = useState(storyAudience);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [saveState, setSaveState] = useState("idle");
  const fileInput = useRef(null);
  const cameraInput = useRef(null);
  const objectUrl = useRef("");
  const activeMedia = suppliedMedia || localMedia;
  const previewUrl = activeMedia?.previewUrl || activeMedia?.url || activeMedia?.data || "";
  const isVideo = String(activeMedia?.type || "").startsWith("video/");
  const to = destination === "person" ? recipients : destination === "group" ? groups : [];
  const recipientIndex = Number(String(recipient).split(":").at(-1));
  const selectedRecipient = Number.isInteger(recipientIndex) && recipientIndex >= 0 ? to[recipientIndex] : null;
  const capability = onQuickSend;
  const needsRecipient = destination === "person" || destination === "group";
  const canSend = Boolean(sessionReady && activeMedia && capability && (!needsRecipient || selectedRecipient && recipientConfirmed));

  const toolList = useMemo(() => editorTools.length ? editorTools : [
    { id: "text", label: "Text", supported: false },
    { id: "draw", label: "Draw", supported: false },
    { id: "stickers", label: "Stickers", supported: false },
    { id: "music", label: "Music", supported: false },
    { id: "crop", label: "Crop / trim", supported: false },
    { id: "filters", label: "Filters", supported: false },
  ], [editorTools]);

  useEffect(() => { setMode(initialMode); }, [initialMode]);
  useEffect(() => { setAudience(storyAudience); }, [storyAudience]);
  useEffect(() => () => { if (objectUrl.current) URL.revokeObjectURL(objectUrl.current); }, []);

  const setWorkflowMode = (next) => {
    setMode(next); setError(""); setStatus(""); onModeChange?.(next);
  };

  const acceptFile = async (file) => {
    if (!file) return;
    if (!file.type.startsWith("image/") && !file.type.startsWith("video/")) {
      setError("Choose a photo or video file."); return;
    }
    if (file.size > (file.type.startsWith("video/") ? 30_000_000 : 8_000_000)) {
      setError(file.type.startsWith("video/") ? "This video exceeds the current 30 MB local preview limit." : "This image exceeds the current 8 MB local preview limit."); return;
    }
    setError(""); setStatus("Media is selected for preview. It has not been uploaded.");
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = URL.createObjectURL(file);
    setLocalMedia({ file, type: file.type, previewUrl: objectUrl.current, name: file.name });
    try { await onPickMedia?.(file); }
    catch (e) { setError(e?.message || "HOWDI could not prepare this media. Your local preview remains available."); }
  };

  const send = async () => {
    if (!canSend || busy) return;
    setBusy(true); setError(""); setStatus("");
    try {
      const result = await onQuickSend({
        media: activeMedia,
        destination,
        recipient: destination === "story" ? null : selectedRecipient,
        audience,
      });
      if (result?.ok !== true) throw new Error(result?.message || "HOWDI did not confirm this share.");
      setStatus(result.message || "HOWDI confirmed the share.");
    } catch (e) {
      setError(e?.message || "The share did not complete. Your selected media remains available to retry.");
    } finally { setBusy(false); }
  };

  const saveDraft = async () => {
    if (!onSaveDraft || saveState === "saving") return;
    setSaveState("saving"); setError("");
    try {
      const result = await onSaveDraft({ media: activeMedia, destination, recipient: selectedRecipient || null });
      if (result?.ok !== true) throw new Error(result?.message || "HOWDI did not confirm that the draft was saved.");
      setSaveState("saved"); setStatus(result.message || "Draft saved.");
    } catch (e) { setSaveState("failed"); setError(e?.message || "Draft could not be saved."); }
  };

  return <main className={`fsw-root ${mode === "edit" ? "is-editing" : "is-quick"} ${theme === "dark" ? "is-dark" : "is-light"}`} aria-label="Create a Story">
    <header className="fsw-topbar">
      <button type="button" className="fsw-close" aria-label="Close Story creator" onClick={onCancel}>×</button>
      <div><p>HOWDI · CONNECT</p><h1>{mode === "quick" ? "Quick Send" : "Edit Story"}</h1></div>
      <div className="fsw-mode-tabs" role="tablist" aria-label="Story creation mode">
        <button type="button" role="tab" aria-selected={mode === "quick"} onClick={() => setWorkflowMode("quick")}>Quick Send</button>
        <button type="button" role="tab" aria-selected={mode === "edit"} onClick={() => setWorkflowMode("edit")}>Edit</button>
      </div>
    </header>
    <div className="fsw-workspace">
      <section className="fsw-stage-column" aria-label="Story preview">
        <div className="fsw-stage-shell">
          <div className="fsw-stage" data-aspect-ratio="9:16">
            {previewUrl ? (isVideo
              ? <video src={previewUrl} controls playsInline muted autoPlay loop aria-label="Story video preview" />
              : <img src={previewUrl} alt="Story media preview" />)
              : <div className="fsw-empty-media"><span aria-hidden="true">＋</span><h2>Preview your moment</h2><p>Your selected media stays in preview until you choose to send it.</p>
                <div><button type="button" onClick={() => fileInput.current?.click()}>Choose photo or video</button><button type="button" onClick={() => cameraInput.current?.click()}>Open camera</button></div>
              </div>}
            <input ref={fileInput} type="file" accept="image/*,video/*" hidden onChange={event => { void acceptFile(event.target.files?.[0]); event.target.value = ""; }}/>
            <input ref={cameraInput} type="file" accept="image/*,video/*" capture="environment" hidden onChange={event => { void acceptFile(event.target.files?.[0]); event.target.value = ""; }}/>
            {previewUrl && <button type="button" className="fsw-change-media" onClick={() => fileInput.current?.click()}>Change media</button>}
          </div>
        </div>
        <div className="fsw-media-note" role="status">{status || (activeMedia ? "Preview only · choose a destination before sending" : "Choose media from your device or camera")}</div>
      </section>
      <section className="fsw-details" aria-label={mode === "edit" ? "Story editing tools" : "Quick Send destination"}>
        {mode === "quick" ? <>
          <div className="fsw-section-heading"><h2>Send to</h2><p>Preview first. Editing is optional.</p></div>
          <div className="fsw-destination" role="group" aria-label="Choose where to share">
            {[ ["story", "Story"], ["post", "Post"], ["person", "Person"], ["group", "Group"] ].map(([key, label]) => <button key={key} type="button" aria-pressed={destination === key} onClick={() => { setDestination(key); setRecipient(""); setRecipientConfirmed(false); setError(""); }}>{label}</button>)}
          </div>
          {(destination === "person" || destination === "group") && <label className="fsw-select-label">{destination === "person" ? "Choose a person" : "Choose an authorized group"}
            <select value={recipient} onChange={event => { setRecipient(event.target.value); setRecipientConfirmed(false); }} disabled={!to.length}>
              <option value="">{to.length ? "Select a recipient" : "No authorized recipients are available"}</option>
              {to.map((item, index) => <option key={`${destination}-${index}`} value={`${destination}:${index}`}>{PUBLIC_NAME(item)}</option>)}
            </select>
          </label>}
          {needsRecipient && selectedRecipient && <label className="fsw-recipient-confirm"><input type="checkbox" checked={recipientConfirmed} onChange={event => setRecipientConfirmed(event.target.checked)}/><span>Confirm sending to <b>{PUBLIC_NAME(selectedRecipient)}</b></span></label>}
          {destination === "story" && <div className="fsw-audience">
            <label htmlFor="fsw-audience">Story audience</label>
            <select id="fsw-audience" value={audience} onChange={event => { setAudience(event.target.value); onStoryAudienceChange?.(event.target.value); }}>
              {["Everyone", "Friends", "Close friends", "Only me"].map(option => <option key={option}>{option}</option>)}
            </select>
          </div>}
          <div className="fsw-contract" role="note">{!sessionReady ? "Sign in through HOWDI before sharing." : !activeMedia ? "Choose media to continue." : !onQuickSend ? "Quick Send is unavailable until the existing authenticated share controller is connected." : needsRecipient && !selectedRecipient ? "Choose a recipient to continue." : needsRecipient && !recipientConfirmed ? "Confirm the recipient before sharing." : "The destination and audience will be confirmed by HOWDI before anything is published."}</div>
          <div className="fsw-actions"><button type="button" className="secondary" disabled={!activeMedia || !onSaveDraft || saveState === "saving"} onClick={() => void saveDraft()}>{saveState === "saving" ? "Saving…" : "Save draft"}</button><button type="button" className="primary" disabled={!canSend || busy} onClick={() => void send()}>{busy ? "Sending…" : "Send to"}</button></div>
        </> : <>
          <div className="fsw-section-heading"><h2>Optional editing</h2><p>Only connected HOWDI tools can be used.</p></div>
          {!editor && <div className="fsw-toolrail" role="toolbar" aria-label="Story tools">
            {toolList.map(tool => <button key={tool.id} type="button" disabled={!tool.supported || typeof onEditorTool !== "function"} aria-disabled={!tool.supported || typeof onEditorTool !== "function"} title={tool.supported ? tool.label : `${tool.label} is unavailable`} onClick={() => onEditorTool?.(tool.id)}><span aria-hidden="true">{tool.icon || "＋"}</span><b>{tool.label}</b>{!tool.supported && <small>Unavailable</small>}</button>)}
          </div>}
          <div className="fsw-editor-slot">{editor || <div className="fsw-editor-empty" role="status">The existing StoryCreateV2 editor will appear here when the host supplies it.</div>}</div>
          <div className="fsw-contract" role="note">AR face effects and unsupported editing tools are not enabled.</div>
          <div className="fsw-actions"><button type="button" className="secondary" disabled={!activeMedia || !onSaveDraft || saveState === "saving"} onClick={() => void saveDraft()}>Save draft</button><button type="button" className="primary" disabled={!onQuickSend || !activeMedia || !sessionReady || busy} onClick={() => void send()}>{busy ? "Sending…" : "Story"}</button><button type="button" className="primary" disabled={!canSend || busy} onClick={() => void send()}>Send to</button></div>
        </>}
        {error && <p className="fsw-error" role="alert">{error}</p>}
      </section>
    </div>
  </main>;
}
