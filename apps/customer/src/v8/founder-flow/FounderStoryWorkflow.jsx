import { useEffect, useMemo, useRef, useState } from "react";
import "./founder-story-workflow.css";

const PUBLIC_NAME = (entry) => {
  const handle = String(entry?.public_username || entry?.username || "").replace(/^@/, "");
  return handle ? `@${handle}` : String(entry?.name || "HOWDI member");
};
const AUDIENCE_CODE = /^aud_[A-Za-z0-9_-]{32}$/;
const audienceListDto = (item) => {
  if (!item || !AUDIENCE_CODE.test(String(item.code || ""))) return null;
  const name = String(item.name || "").trim();
  const version = Number(item.version);
  const memberCount = Number(item.memberCount ?? item.member_count);
  if (!name || !Number.isSafeInteger(version) || version < 1 || !Number.isSafeInteger(memberCount) || memberCount < 1 || memberCount > 200) return null;
  return { code: String(item.code), name, emoji: String(item.emoji || ""), version, memberCount };
};
const recipientId = (item, destination) => destination === "group"
  ? item?.group_id ?? item?.id ?? null
  : item?.user_id ?? item?.id ?? null;
const recipientKey = (item, destination) => {
  const id = recipientId(item, destination);
  return id == null || String(id).trim() === "" ? "" : `${destination}:${String(id)}`;
};
const newPublishRequestKey = () => {
  const source = globalThis.crypto;
  if (!source) return "";
  if (typeof source.randomUUID === "function") return source.randomUUID();
  if (typeof source.getRandomValues !== "function") return "";
  const bytes = source.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map(value => value.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

/**
 * Desktop/tablet Story creation frame. The host supplies the authenticated
 * audience manager, existing StoryCreateV2 handoff, and share callbacks. This
 * component owns layout and destination confirmation; it never publishes
 * media or invents a successful result by itself.
 */
export default function FounderStoryWorkflow({
  mode: initialMode = "quick",
  media: suppliedMedia = null,
  recipients = [],
  groups = [],
  editor = null,
  editorTools = [],
  sessionScope = null,
  renderAudienceManager = null,
  audienceManagerState = "idle",
  audienceManagerMessage = "",
  onRetryAudienceManager,
  onEditStory,
  onPickMedia,
  onQuickSend,
  onSaveDraft,
  onCancel,
  onModeChange,
  onEditorTool,
  storyAudience = "Everyone",
  storyAudienceList: suppliedAudienceList = null,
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
  const [audienceList, setAudienceList] = useState(() => audienceListDto(suppliedAudienceList));
  const [audienceManagerOpen, setAudienceManagerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [saveState, setSaveState] = useState("idle");
  const fileInput = useRef(null);
  const cameraInput = useRef(null);
  const objectUrl = useRef("");
  const publishRequestKey = useRef("");
  const activeMedia = suppliedMedia || localMedia;
  const previewUrl = activeMedia?.previewUrl || activeMedia?.url || activeMedia?.data || "";
  const isVideo = String(activeMedia?.type || "").startsWith("video/");
  const to = destination === "person" ? recipients : destination === "group" ? groups : [];
  const selectedRecipient = to.find(item => recipientKey(item, destination) === recipient) || null;
  const capability = onQuickSend;
  const needsRecipient = destination === "person" || destination === "group";
  const supportedStoryAudience = ["Everyone", "Friends", "Close friends", "Only me", "Named list"].includes(audience);
  const privateAudienceValid = audience === "Named list" ? Boolean(audienceListDto(audienceList)) : supportedStoryAudience;
  const canSend = Boolean(sessionReady && activeMedia && capability && (!needsRecipient || selectedRecipient && recipientConfirmed) && (destination !== "story" || privateAudienceValid));

  const toolList = useMemo(() => editorTools.length ? editorTools : [
    { id: "text", label: "Text", supported: false },
    { id: "draw", label: "Draw", supported: false },
    { id: "stickers", label: "Stickers", supported: false },
    { id: "music", label: "Music", supported: false },
    { id: "crop", label: "Crop / trim", supported: false },
    { id: "filters", label: "Filters", supported: false },
  ], [editorTools]);

  useEffect(() => { setMode(initialMode); }, [initialMode]);
  useEffect(() => {
    setAudience(storyAudience);
    setAudienceList(audienceListDto(suppliedAudienceList));
    publishRequestKey.current = "";
  }, [storyAudience, suppliedAudienceList?.code, suppliedAudienceList?.version, suppliedAudienceList?.name, suppliedAudienceList?.emoji, suppliedAudienceList?.memberCount, suppliedAudienceList?.member_count]);
  useEffect(() => () => { if (objectUrl.current) URL.revokeObjectURL(objectUrl.current); }, []);

  const setWorkflowMode = (next) => {
    if (next === "edit" && typeof onEditStory === "function") {
      onEditStory(activeMedia, { audience, audienceList, requestKey: publishRequestKey.current, clientRequestKey: publishRequestKey.current });
      return;
    }
    setMode(next); setError(""); setStatus(""); onModeChange?.(next);
  };

  const chooseAudience = (next, list = null) => {
    const named = next === "Named list";
    const selected = named ? audienceListDto(list) : null;
    setAudience(next);
    setAudienceList(selected);
    setError(""); setStatus(""); publishRequestKey.current = "";
    // Keep the original first-argument audience string contract. Codex can
    // consume the selected saved-list DTO as the new second argument.
    onStoryAudienceChange?.(next, selected);
  };

  const selectNamedAudience = (item) => {
    const selected = audienceListDto(item);
    if (!selected || !selected.name) {
      setError("HOWDI did not return a current saved audience with recipients. Review the list and try again; this Story will not be shared publicly.");
      return;
    }
    chooseAudience("Named list", selected);
    setAudienceManagerOpen(false);
    setStatus(`${selected.emoji ? `${selected.emoji} ` : ""}${selected.name} selected · ${selected.memberCount} included`);
  };

  const onAudienceArchived = (item) => {
    if (String(item?.code || "") !== audienceList?.code) return;
    chooseAudience("Named list", null);
    setError("The selected private audience was removed. Choose another saved list before sharing; this Story will not be made public.");
  };

  const audienceManagerProps = {
    selectedCode: audienceList?.code || "",
    sessionScope,
    onSelect: selectNamedAudience,
    onArchive: onAudienceArchived,
    onClose: () => setAudienceManagerOpen(false),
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
    publishRequestKey.current = "";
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
      const payload = {
        media: activeMedia,
        destination,
        recipient: destination === "story" ? null : selectedRecipient,
      };
      if (destination === "story") {
        payload.audience = audience;
        if (audience === "Named list") {
          const selected = audienceListDto(audienceList);
          if (!selected) throw new Error("Choose a saved private audience again before sharing. This Story will not be made public.");
          if (!publishRequestKey.current) publishRequestKey.current = newPublishRequestKey();
          if (!publishRequestKey.current) throw new Error("Secure retry protection is unavailable in this browser. Your private Story was not shared.");
          payload.audience_list_code = selected.code;
          payload.audience_list_version = selected.version;
          payload.client_request_key = publishRequestKey.current;
          // Preserve the existing host callback contract while the request
          // itself uses the explicit, server-validated fields above.
          payload.audienceList = selected;
          payload.requestKey = publishRequestKey.current;
        }
      }
      const result = await onQuickSend(payload);
      const hasStoryRecord = destination === "story" && result?.story && result.story.id != null;
      if (result?.ok !== true && !hasStoryRecord) throw new Error(result?.message || "HOWDI did not confirm this share.");
      if (destination === "story" && !hasStoryRecord) throw new Error("HOWDI did not return the published Story record. Please retry; this Story is not marked as shared.");
      if (destination === "story" && audience === "Named list" && (!result.audience_summary || !String(result.audience_summary.name || "").trim() || !Number.isSafeInteger(Number(result.audience_summary.member_count ?? result.audience_summary.memberCount)) || Number(result.audience_summary.member_count ?? result.audience_summary.memberCount) < 1)) {
        throw new Error("HOWDI did not confirm the private audience recipients. The Story is not marked as shared; retry to check its status.");
      }
      const summary = result.audience_summary;
      const audienceText = summary && audience === "Named list"
        ? `Shared to ${summary.emoji ? `${summary.emoji} ` : ""}${summary.name} · ${Number(summary.member_count ?? summary.memberCount)} included`
        : "HOWDI confirmed the share.";
      setStatus(audience === "Named list" && summary ? audienceText : result.message || audienceText);
      publishRequestKey.current = "";
    } catch (e) {
      setError(e?.message || "The share did not complete. Your selected media remains available to retry.");
    } finally { setBusy(false); }
  };

  const saveDraft = async () => {
    if (!onSaveDraft || saveState === "saving") return;
    setSaveState("saving"); setError("");
    try {
      const payload = { media: activeMedia, destination, recipient: selectedRecipient || null };
      if (destination === "story") {
        payload.audience = audience;
        if (audience === "Named list") {
          const selected = audienceListDto(audienceList);
          if (!selected) throw new Error("Choose a saved private audience before saving this Story draft.");
          payload.audience_list_code = selected.code;
          payload.audience_list_version = selected.version;
          if (publishRequestKey.current) payload.client_request_key = publishRequestKey.current;
          payload.audienceList = selected;
          if (publishRequestKey.current) payload.requestKey = publishRequestKey.current;
        }
      }
      const result = await onSaveDraft(payload);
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
            {[ ["story", "Story"], ["post", "Post"], ["person", "Person"], ["group", "Group"] ].map(([key, label]) => <button key={key} type="button" aria-pressed={destination === key} onClick={() => { setDestination(key); setRecipient(""); setRecipientConfirmed(false); setError(""); setStatus(""); publishRequestKey.current = ""; }}>{label}</button>)}
          </div>
          {(destination === "person" || destination === "group") && <label className="fsw-select-label">{destination === "person" ? "Choose a person" : "Choose an authorized group"}
            <select value={recipient} onChange={event => { setRecipient(event.target.value); setRecipientConfirmed(false); setError(""); setStatus(""); publishRequestKey.current = ""; }} disabled={!to.some(item => recipientKey(item, destination))}>
              <option value="">{to.some(item => recipientKey(item, destination)) ? "Select a recipient" : "No authorized recipients are available"}</option>
              {to.map((item, index) => <option key={`${destination}-${recipientKey(item, destination) || `unavailable-${index}`}`} value={recipientKey(item, destination)} disabled={!recipientKey(item, destination)}>{PUBLIC_NAME(item)}</option>)}
            </select>
          </label>}
          {needsRecipient && selectedRecipient && <label className="fsw-recipient-confirm"><input type="checkbox" checked={recipientConfirmed} onChange={event => setRecipientConfirmed(event.target.checked)}/><span>Confirm sending to <b>{PUBLIC_NAME(selectedRecipient)}</b></span></label>}
          {destination === "story" && <div className="fsw-audience">
            <label htmlFor="fsw-audience">Story audience</label>
            <select id="fsw-audience" value={audience} onChange={event => chooseAudience(event.target.value)}>
              {["Everyone", "Friends", "Close friends", "Only me", "Named list"].map(option => <option key={option}>{option}</option>)}
            </select>
            {audience === "Named list" && <>
              <div className={`fsw-private-audience${audienceList ? " selected" : ""}`} aria-live="polite">
                {audienceList
                  ? <><span className="fsw-private-audience-mark" aria-hidden="true">{audienceList.emoji || "👥"}</span><span><strong>{audienceList.name}</strong><small>{audienceList.memberCount} selected HOWDI accounts can view. Members cannot see one another.</small></span></>
                  : <span><strong>Private audience not selected</strong><small>Choose a saved list to continue. This Story will not switch to public.</small></span>}
              </div>
              <div className="fsw-audience-manager-actions">
                <button type="button" className="fsw-audience-manager-button" disabled={!sessionReady || typeof renderAudienceManager !== "function" || audienceManagerState === "loading" || audienceManagerState === "unavailable"} onClick={() => { setError(""); setAudienceManagerOpen(true); }}>
                  {audienceManagerState === "loading" ? "Loading saved lists…" : audienceList ? "Change private list" : "Choose private list"}
                </button>
                {audienceManagerState === "error" && onRetryAudienceManager && <button type="button" className="fsw-audience-retry" onClick={() => void onRetryAudienceManager()}>Retry</button>}
              </div>
              {!sessionReady && <p className="fsw-audience-error" role="status">Sign in through the HOWDI account session to view and select private audiences.</p>}
              {sessionReady && typeof renderAudienceManager !== "function" && <p className="fsw-audience-error" role="status">The saved-audience panel is not connected yet. This Story remains private and cannot be sent as a public fallback.</p>}
              {audienceManagerState === "error" && <p className="fsw-audience-error" role="alert">{audienceManagerMessage || "Saved audiences could not load. Retry before sharing."}</p>}
              {audienceManagerState === "unavailable" && <p className="fsw-audience-error" role="status">Saved private audiences are unavailable until HOWDI connects the approved account service.</p>}
            </>}
            <div className="fsw-audience-summary" role="status" aria-live="polite">
              {audience === "Named list"
                ? audienceList ? <><strong>Private audience · {audienceList.emoji ? `${audienceList.emoji} ` : ""}{audienceList.name}</strong><span>{audienceList.memberCount} saved accounts are selected. HOWDI checks the list version when sharing.</span></>
                  : <><strong>Private audience required</strong><span>Select a saved list. The app will not fall back to public sharing.</span></>
                : <><strong>Audience: {audience}</strong><span>{audience === "Only me" ? "Only you can view this Story." : audience === "Close friends" ? "Only your saved Close friends can view this Story." : audience === "Friends" ? "Only mutual follows can view this Story." : "This Story can be viewed by everyone."}</span></>}
            </div>
          </div>}
          <div className="fsw-contract" role="note">{!sessionReady ? "Sign in through HOWDI before sharing." : !activeMedia ? "Choose media to continue." : !onQuickSend ? "Quick Send is unavailable until the existing authenticated share controller is connected." : needsRecipient && !selectedRecipient ? "Choose an authorized recipient to continue." : needsRecipient && !recipientConfirmed ? "Confirm the selected HOWDI recipient before sharing." : destination === "story" && !privateAudienceValid ? "Choose a valid saved audience and current version before sharing. This Story will not be made public." : "The existing HOWDI controller must confirm the share before it is marked complete."}</div>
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
    {audienceManagerOpen && typeof renderAudienceManager === "function" && renderAudienceManager(audienceManagerProps)}
  </main>;
}
