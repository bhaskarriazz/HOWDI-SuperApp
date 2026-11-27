import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import "./founder-vibe-comments.css";

const authorHandle = (row) => {
  const value = row?.public_username || row?.creator?.username || row?.author?.public_username;
  return value ? `@${String(value).replace(/^@/, "")}` : "HOWDI member";
};
const exactCount = (result = {}) => {
  const value = result.commentCount ?? result.comment_count ?? result.totalCount ?? result.total_count;
  if (value == null || value === "") return null;
  const count = Number(value);
  return Number.isFinite(count) ? count : null;
};

function normalizeRow(row) {
  const creator = row?.creator || row?.author || {};
  const isMine = row?.is_mine === true || creator.isSelf === true;
  return {
    ...row,
    content: row?.content ?? row?.comment_text ?? "",
    full_name: creator.full_name || creator.name || row?.full_name || "HOWDI member",
    public_username: creator.public_username || creator.username || row?.public_username || "",
    profile_image: creator.profile_image || creator.avatar || row?.profile_image || "",
    verified: creator.verified === true || row?.verified === true,
    is_deleted: row?.is_deleted === true || row?.status === "deleted",
    is_mine: isMine,
    canEdit: row?.canEdit === true || isMine,
    canDelete: row?.canDelete === true || isMine,
    reply_count: Number(row?.reply_count || 0),
    like_count: Number(row?.like_count || row?.likes || 0),
    liked_by_viewer: Boolean(row?.liked_by_viewer ?? row?.viewer_liked),
  };
}

function relativeTime(value) {
  if (!value) return "";
  const date = new Date(value);
  const seconds = Math.round((date.getTime() - Date.now()) / 1000);
  if (!Number.isFinite(seconds)) return "";
  const abs = Math.abs(seconds);
  const [amount, unit] = abs < 60 ? [seconds, "second"] : abs < 3600 ? [Math.round(seconds / 60), "minute"] : abs < 86400 ? [Math.round(seconds / 3600), "hour"] : abs < 604800 ? [Math.round(seconds / 86400), "day"] : abs < 2629800 ? [Math.round(seconds / 604800), "week"] : abs < 31557600 ? [Math.round(seconds / 2629800), "month"] : [Math.round(seconds / 31557600), "year"];
  try { return new Intl.RelativeTimeFormat(undefined, { numeric: "auto" }).format(amount, unit); }
  catch { return date.toLocaleDateString(); }
}

function CommentRow({ row: raw, controller, onReply, onEdit, onChanged, isReply = false, canReply = true }) {
  const row = normalizeRow(raw);
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rowError, setRowError] = useState("");
  const [translation, setTranslation] = useState("");
  const [showTranslation, setShowTranslation] = useState(false);
  const menuRef = useRef(null);
  const menuButtonRef = useRef(null);
  const canEdit = !row.is_deleted && row.canEdit && typeof controller?.updateComment === "function";
  const canDelete = !row.is_deleted && row.canDelete && typeof controller?.deleteComment === "function";
  const reportable = typeof controller?.reportComment === "function";
  const blockable = !row.is_deleted && !row.is_mine && typeof controller?.blockAuthor === "function" && row.public_username;
  const translationLanguage = controller?.preferredLanguage || "te";
  const translationLabel = controller?.preferredLanguageName || (translationLanguage === "te" ? "Telugu" : translationLanguage);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const outside = (event) => { if (!menuRef.current?.contains(event.target)) setMenuOpen(false); };
    const keyboard = (event) => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setMenuOpen(false); menuButtonRef.current?.focus?.({ preventScroll: true }); }
    };
    document.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", keyboard, true);
    return () => { document.removeEventListener("pointerdown", outside); window.removeEventListener("keydown", keyboard, true); };
  }, [menuOpen]);

  const run = async (fn, action) => {
    if (!fn || busy) return;
    setBusy(true); setRowError("");
    try {
      const result = await fn();
      if (action === "translate") {
        const translated = typeof result?.translated_text === "string" ? result.translated_text
          : typeof result?.translatedText === "string" ? result.translatedText
            : typeof result?.translation === "string" ? result.translation
              : typeof result?.translation?.text === "string" ? result.translation.text : "";
        if (!translated.trim()) throw new Error("The translation service did not return translated text.");
        setTranslation(translated.trim());
        setShowTranslation(true);
      } else {
        await onChanged?.({ result, action, row });
      }
    }
    catch (error) { setRowError(error?.message || `Could not ${action} this comment.`); }
    finally { setBusy(false); setMenuOpen(false); menuButtonRef.current?.focus?.({ preventScroll: true }); }
  };

  const edit = () => { setMenuOpen(false); onEdit?.(row); };
  const remove = () => {
    if (!canDelete || busy) return;
    if (!window.confirm("Delete this comment? Replies will remain in their thread.")) return;
    void run(() => controller.deleteComment(row), "delete");
  };
  const block = () => {
    if (!blockable || busy) return;
    const handle = `@${String(row.public_username).replace(/^@/, "")}`;
    if (!window.confirm(`Block ${handle}? They will no longer be able to follow or message you.`)) return;
    void run(() => controller.blockAuthor(row.public_username, row), "block");
  };

  return <article className={`fvc-comment${isReply ? " is-reply" : ""}`} data-comment-id={String(row.id || "")}>
    <div className="fvc-avatar" aria-hidden="true">{row.profile_image ? <img src={row.profile_image} alt=""/> : String(row.full_name || "H").trim().slice(0, 1).toUpperCase()}</div>
    <div className="fvc-comment-body">
      <header className="fvc-comment-meta"><strong>{row.full_name}{row.verified && <span className="fvc-verified" aria-label="Verified account">✓</span>}</strong><span>{authorHandle(row)}</span><time dateTime={row.created_at || undefined}>{relativeTime(row.created_at)}{row.edited_at ? <span className="fvc-edited" title={`Edited ${new Date(row.edited_at).toLocaleString()}`}> · Edited</span> : null}</time></header>
      <p>{row.is_deleted ? <i>This comment was deleted.</i> : showTranslation && translation ? translation : row.content}</p>
      {controller?.supportsTranslation && typeof controller.translateComment === "function"
        ? <button className="fvc-text-action" type="button" disabled={busy} onClick={() => translation ? setShowTranslation(value => !value) : run(() => controller.translateComment(row.id, translationLanguage), "translate")}>
          {busy ? `Translating to ${translationLabel}…` : translation ? showTranslation ? "Show original" : `Show ${translationLabel}` : `Translate to ${translationLabel}`}
        </button>
        : null}
      {showTranslation && translation && <small className="fvc-translation-result" role="status">Service translation · {translationLabel}</small>}
      <div className="fvc-comment-actions">
        {!row.is_deleted && typeof controller?.likeComment === "function" && <button type="button" aria-pressed={row.liked_by_viewer} disabled={busy} onClick={() => run(() => controller.likeComment(row), "update")}>{row.liked_by_viewer ? "Liked" : "Like"}{row.like_count ? ` · ${row.like_count}` : ""}</button>}
        {!row.is_deleted && canReply && typeof controller?.createComment === "function" && <button type="button" disabled={busy} onClick={() => onReply(row)}>Reply</button>}
        {(canEdit || canDelete || reportable || blockable) && <div className="fvc-more-wrap" ref={menuRef}>
          <button ref={menuButtonRef} type="button" aria-label={`More actions for comment by ${authorHandle(row)}`} aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(value => !value)}>•••</button>
          {menuOpen && <div className="fvc-more-menu" role="menu" aria-label="Comment actions">
            {canEdit && <button type="button" role="menuitem" onClick={edit}>Edit comment</button>}
            {canDelete && <button type="button" role="menuitem" className="danger" onClick={remove}>Delete comment</button>}
            {reportable && <button type="button" role="menuitem" onClick={() => run(() => controller.reportComment(row), "report")}>Report comment</button>}
            {blockable && <button type="button" role="menuitem" onClick={block}>Block {authorHandle(row)}</button>}
          </div>}
        </div>}
      </div>
      {rowError && <p className="fvc-row-error" role="alert">{rowError}</p>}
    </div>
  </article>;
}

function CommentsPanel({ vibe, controller, onClose, count, mobile = false, tv = false, theme = "light", contentLabel = "HOWDI VIBE", showSort = true, draftStore, draftKey = "" }) {
  const composerId = useId();
  const maxCommentLength = Number.isSafeInteger(Number(controller?.maxCommentLength)) && Number(controller.maxCommentLength) > 0 ? Number(controller.maxCommentLength) : 1200;
  const [sort, setSort] = useState("top");
  const [rows, setRows] = useState([]);
  const [page, setPage] = useState({ hasMore: false, nextCursor: null });
  const [displayCount, setDisplayCount] = useState(count);
  const [canComment, setCanComment] = useState(() => controller?.commentsAllowed ?? vibe?.allow_comments ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState(() => draftStore?.current?.get(draftKey) || "");
  const [replyTo, setReplyTo] = useState(null);
  const [editing, setEditing] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [expanded, setExpanded] = useState({});
  const [replies, setReplies] = useState({});
  const [threadBusy, setThreadBusy] = useState({});
  const [sheetHeight, setSheetHeight] = useState(64);
  const listRef = useRef(null);
  const composerRef = useRef(null);
  const panelRef = useRef(null);
  const requestId = useRef(0);
  const pointerStart = useRef(null);
  const canCreate = (canComment === true || controller?.commentsAllowed === true) && typeof controller?.createComment === "function";
  const createMessage = canComment === false || controller?.commentsAllowed === false
    ? controller?.commentsOffMessage || "Comments are turned off for this post."
    : controller?.composerMessage || "Commenting is unavailable for this discussion.";
  const setDraftValue = useCallback((value, { persist = true } = {}) => {
    setDraft(value);
    if (!persist || !draftKey || !draftStore?.current) return;
    if (value) draftStore.current.set(draftKey, value);
    else draftStore.current.delete(draftKey);
  }, [draftKey, draftStore]);

  const canLoad = typeof controller?.loadComments === "function";
  const reload = useCallback(async (selectedSort = sort, cursor = null, append = false) => {
    if (!canLoad) { setRows([]); setError("Comments are unavailable until this Vibe has an authenticated comments contract."); return; }
    const request = ++requestId.current;
    setLoading(true); setError("");
    try {
      const result = await controller.loadComments({ vibe, sort: selectedSort, cursor });
      if (request !== requestId.current) return;
      if (typeof result?.allowComments === "boolean") setCanComment(result.allowComments);
      const resultRows = Array.isArray(result?.comments) ? result.comments : Array.isArray(result?.items) ? result.items : [];
      setRows(previous => append ? [...previous, ...resultRows] : resultRows);
      setPage({ hasMore: Boolean(result?.hasMore ?? result?.has_more), nextCursor: result?.nextCursor ?? result?.next_cursor ?? null });
      const total = controller?.suppressListCount ? null : exactCount(result || {});
      if (total != null) setDisplayCount(total);
    } catch (e) {
      if (request === requestId.current) { setRows([]); setError(e?.message || "Comments could not load."); }
    } finally { if (request === requestId.current) setLoading(false); }
  }, [canLoad, controller, sort, vibe]);

  useEffect(() => { void reload(sort); return () => { requestId.current += 1; }; }, [reload, sort]);
  useEffect(() => { setDisplayCount(count); }, [count, vibe?.id]);
  useEffect(() => { setCanComment(controller?.commentsAllowed ?? vibe?.allow_comments ?? null); }, [controller?.commentsAllowed, vibe?.allow_comments, vibe?.id]);
  useEffect(() => {
    setRows([]); setPage({ hasMore: false, nextCursor: null });
    setDraft(draftStore?.current?.get(draftKey) || "");
    setReplyTo(null); setEditing(null); setExpanded({}); setReplies({}); setThreadBusy({}); setError(""); setSort("top");
  }, [draftKey, draftStore, vibe?.id]);
  useEffect(() => {
    if (tv) panelRef.current?.querySelector("button:not(:disabled)")?.focus({ preventScroll: true });
    else if (canCreate || editing) composerRef.current?.focus({ preventScroll: true });
    else panelRef.current?.querySelector("button:not(:disabled)")?.focus({ preventScroll: true });
  }, [canCreate, editing, tv]);

  const refresh = async () => reload(sort);
  const openReply = (row) => {
    const normalized = normalizeRow(row);
    setEditing(null); setReplyTo({ id: normalized.parent_comment_id || normalized.id, handle: authorHandle(normalized) });
    composerRef.current?.focus({ preventScroll: true });
  };
  const startEdit = (row) => { setReplyTo(null); setEditing(normalizeRow(row)); setDraftValue(String(row.content ?? row.comment_text ?? ""), { persist: false }); composerRef.current?.focus({ preventScroll: true }); };

  const loadThread = async (row, append = false) => {
    const id = String(row.id);
    if (typeof controller?.loadReplies !== "function") return;
    setThreadBusy(state => ({ ...state, [id]: true }));
    try {
      const page = await controller.loadReplies({ vibe, parentId: row.id, cursor: append ? replies[id]?.nextCursor : null });
      const values = Array.isArray(page?.comments) ? page.comments : page?.items || [];
      setReplies(state => ({ ...state, [id]: { items: append ? [...(state[id]?.items || []), ...values] : values, hasMore: Boolean(page?.hasMore ?? page?.has_more), nextCursor: page?.nextCursor ?? page?.next_cursor ?? null } }));
    } catch (e) { setError(e?.message || "Replies could not load."); }
    finally { setThreadBusy(state => ({ ...state, [id]: false })); }
  };

  const submit = async (event) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || submitting) return;
    if (editing) {
      if (typeof controller?.updateComment !== "function") return;
      setSubmitting(true); setError("");
      try {
        await controller.updateComment({ comment: editing, content: text });
        const parentId = Number(editing.parent_comment_id || 0);
        setDraftValue(""); setEditing(null);
        if (parentId) { const parent = rows.find(row => Number(row.id) === parentId); if (parent) await loadThread(parent); else await refresh(); }
        else await refresh();
      }
      catch (e) { setError(e?.message || "Your edit could not be saved."); }
      finally { setSubmitting(false); }
      return;
    }
    if (!canCreate) return;
    setSubmitting(true); setError("");
    try {
      const created = await controller.createComment({ vibe, content: text, parentCommentId: replyTo?.id || null });
      const total = exactCount(created || {});
      if (total != null) setDisplayCount(total);
      else setDisplayCount(null);
      setDraftValue(""); setReplyTo(null);
      if (total != null) controller?.onCountChange?.(total);
      if (replyTo?.id) {
        setExpanded(state => ({ ...state, [String(replyTo.id)]: true }));
        const parent = rows.find(row => String(row.id) === String(replyTo.id));
        if (parent) await loadThread(parent); else await refresh();
      } else if (created?.comment) setRows(previous => [...previous.filter(row => String(row.id) !== String(created.comment.id)), created.comment]);
      else await refresh();
    } catch (e) { setError(e?.message || "Your comment could not be sent. Your draft is still here."); }
    finally { setSubmitting(false); }
  };

  const toggleThread = async (row) => {
    const id = String(row.id); const open = !expanded[id]; setExpanded(state => ({ ...state, [id]: open }));
    if (open && !replies[id]) await loadThread(row);
  };
  const beginResize = (event) => { if (!mobile) return; event.preventDefault(); pointerStart.current = { y: event.clientY, height: sheetHeight }; event.currentTarget.setPointerCapture?.(event.pointerId); };
  const resizeByKey = (event) => {
    const step = event.shiftKey ? 10 : 4;
    if (event.key === "ArrowUp" || event.key === "ArrowRight") { event.preventDefault(); setSheetHeight(value => Math.min(84, value + step)); }
    if (event.key === "ArrowDown" || event.key === "ArrowLeft") { event.preventDefault(); setSheetHeight(value => Math.max(44, value - step)); }
    if (event.key === "Home") { event.preventDefault(); setSheetHeight(44); }
    if (event.key === "End") { event.preventDefault(); setSheetHeight(84); }
  };
  const resize = (event) => {
    if (!pointerStart.current) return;
    const delta = pointerStart.current.y - event.clientY;
    const next = Math.max(44, Math.min(84, pointerStart.current.height + delta / Math.max(1, innerHeight) * 100));
    setSheetHeight(next);
  };
  const stopResize = () => { pointerStart.current = null; };

  const countLabel = displayCount == null ? null : Number(displayCount).toLocaleString();
  const handleRowChange = async ({ result, action, row } = {}) => {
    const total = exactCount(result || {});
    if (total != null) setDisplayCount(total);
    else if (action === "delete") setDisplayCount(null);
    if (total != null) controller?.onCountChange?.(total);
    const parentId = Number(row?.parent_comment_id || 0);
    if (parentId) { const parent = rows.find(item => Number(item.id) === parentId); if (parent) await loadThread(parent); else await refresh(); }
    else await refresh();
  };
  return <section ref={panelRef} className={`fvc-panel is-${theme === "dark" ? "dark" : "light"}${mobile ? " mobile" : ""}${tv ? " tv" : ""}`} style={mobile ? { "--fvc-sheet-height": `${sheetHeight}dvh` } : undefined} aria-label="Comments panel">
    {mobile && <button className="fvc-drag-handle" type="button" role="separator" tabIndex={0} aria-orientation="horizontal" aria-label="Resize comments panel" aria-valuemin="44" aria-valuemax="84" aria-valuenow={Math.round(sheetHeight)} onKeyDown={resizeByKey} onPointerDown={beginResize} onPointerMove={resize} onPointerUp={stopResize} onPointerCancel={stopResize}><span/></button>}
    <header className="fvc-panel-head"><div><p className="fvc-kicker">{vibe?.creator?.username ? `@${String(vibe.creator.username).replace(/^@/, "")}` : contentLabel}</p><h2>Comments {countLabel != null && <span>{countLabel}</span>}</h2></div><button type="button" aria-label="Close comments" onClick={onClose}>×</button></header>
    {showSort && <div className="fvc-sort" role="group" aria-label="Sort comments">
      {[ ["top", "Top"], ["latest", "Newest"] ].map(([value, label]) => <button key={value} type="button" disabled={!canLoad} aria-pressed={sort === value} onClick={() => { setRows([]); setPage({ hasMore: false, nextCursor: null }); setSort(value); if (listRef.current) listRef.current.scrollTop = 0; }}>{label}</button>)}
    </div>}
    {controller?.supportsTranslation && <div className="fvc-translation-policy" role="note">Translation uses the connected service and your preferred language ({controller.preferredLanguageName || controller.preferredLanguage || "Telugu"}).</div>}
    <div className="fvc-list" ref={listRef} aria-live="polite">
      {loading && <p className="fvc-state" role="status">Loading comments…</p>}
      {!loading && error && <div className="fvc-state error" role="alert"><span>{error}</span>{canLoad && <button type="button" onClick={() => reload(sort)}>Retry</button>}</div>}
      {!loading && !error && !rows.length && <p className="fvc-state">No comments yet. Start the conversation.</p>}
      {!loading && !error && rows.map(raw => {
        const row = normalizeRow(raw); const key = String(row.id);
        return <div className="fvc-thread" key={key}>
          <CommentRow row={row} controller={controller} onReply={openReply} onEdit={startEdit} onChanged={handleRowChange} canReply={canCreate}/>
          {row.reply_count > 0 && (typeof controller?.loadReplies === "function"
            ? <button className="fvc-thread-toggle" type="button" aria-expanded={Boolean(expanded[key])} disabled={threadBusy[key]} onClick={() => void toggleThread(row)}>{expanded[key] ? "Hide replies" : `View ${row.reply_count} ${row.reply_count === 1 ? "reply" : "replies"}`}</button>
            : <span className="fvc-thread-unavailable">{row.reply_count} replies · unavailable</span>)}
          {expanded[key] && <div className="fvc-replies">
            {threadBusy[key] && <p role="status">Loading replies…</p>}
            {(replies[key]?.items || []).map(reply => <CommentRow key={String(reply.id)} row={reply} controller={controller} onReply={openReply} onEdit={startEdit} onChanged={handleRowChange} isReply canReply={canCreate}/>)}
            {replies[key]?.hasMore && <button type="button" onClick={() => void loadThread(row, true)}>Show more replies</button>}
          </div>}
        </div>;
      })}
      {!loading && !error && page.hasMore && page.nextCursor && <button className="fvc-load-more" type="button" onClick={() => void reload(sort, page.nextCursor, true)}>Show older comments</button>}
    </div>
    {(replyTo || editing) && <div className="fvc-composer-context"><span>{editing ? "Editing your comment" : <>Replying to <b>{replyTo.handle}</b></>}</span><button type="button" aria-label="Cancel reply or edit" onClick={() => { setEditing(null); setReplyTo(null); setDraftValue(""); }}>×</button></div>}
    <form className="fvc-composer" onSubmit={submit}>
      <label className="fvc-sr-only" htmlFor={composerId}>{editing ? "Edit your comment" : replyTo ? `Reply to ${replyTo.handle}` : "Add a comment"}</label>
      <textarea ref={composerRef} id={composerId} rows="2" maxLength={maxCommentLength} value={draft} onChange={event => setDraftValue(event.target.value, { persist: !editing })} onKeyDown={event => { if ((event.ctrlKey || event.metaKey) && event.key === "Enter") void submit(event); }} placeholder={editing ? "Edit your comment…" : replyTo ? `Reply to ${replyTo.handle}…` : "Add to the conversation…"} disabled={!canCreate && !editing}/>
      <div className="fvc-composer-foot"><span>{draft.length}/{maxCommentLength} · Ctrl/⌘ + Enter</span><button type="submit" disabled={submitting || !draft.trim() || (editing ? typeof controller?.updateComment !== "function" : !canCreate)}>{submitting ? "Sending…" : editing ? "Save" : "Comment"}</button></div>
      {!canCreate && !editing && <small>{createMessage}</small>}
    </form>
  </section>;
}

/**
 * Contextual comments layout for the existing Vibe player. `player` is never
 * conditionally unmounted, so opening/resizing comments cannot reset playback.
 * `controller` is the host's authenticated, Vibe-scoped adapter; missing
 * methods are omitted and never replaced by local fake success.
 */
export default function FounderVibeCommentsLayout({ vibe, player, controller, open = false, onOpen, onClose, layout = "landscape", theme = "light", className = "" }) {
  const rootRef = useRef(null);
  const openButtonRef = useRef(null);
  const restoreFocus = useRef(false);
  const [internalOpen, setInternalOpen] = useState(Boolean(open));
  const isOpen = open || internalOpen;
  const mobile = layout === "mobile" || layout === "tablet";
  const tv = layout === "tv" || layout === "tv-portrait";
  const portrait = layout === "portrait" || layout === "tv-portrait";
  const rootClass = useMemo(() => `fvc-root ${mobile ? "is-mobile" : ""} ${portrait ? "is-portrait" : "is-landscape"} ${tv ? "is-tv" : ""} ${theme === "dark" ? "is-dark" : "is-light"} ${className}`.trim(), [mobile, portrait, tv, theme, className]);
  const openPanel = () => { restoreFocus.current = true; setInternalOpen(true); onOpen?.(); };
  const closePanel = useCallback(() => { setInternalOpen(false); onClose?.(); }, [onClose]);
  const handleRemoteNavigation = useCallback((event) => {
    if (!tv || event.altKey || event.ctrlKey || event.metaKey) return;
    if ((event.key === "Escape" || event.key === "Backspace") && isOpen) {
      event.preventDefault(); closePanel(); return;
    }
    const directions = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    const direction = directions[event.key];
    if (!direction) return;
    const target = event.target;
    if (target?.matches?.("input, textarea, select, video, audio, [role='slider'], [contenteditable='true']") || target?.closest?.("input, textarea, select, video, audio, [role='slider'], [contenteditable='true']")) return;
    const root = rootRef.current;
    const candidates = [...(root?.querySelectorAll("button:not(:disabled), a[href], input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex='-1'])") || [])]
      .filter(item => item.getClientRects().length && getComputedStyle(item).visibility !== "hidden");
    if (!candidates.length) return;
    const currentIndex = candidates.indexOf(document.activeElement);
    if (currentIndex < 0) { event.preventDefault(); candidates[0].focus({ preventScroll: true }); return; }
    const current = candidates[currentIndex].getBoundingClientRect();
    const cx = current.left + current.width / 2; const cy = current.top + current.height / 2;
    let best = null; let bestScore = Infinity;
    for (const candidate of candidates) {
      if (candidate === document.activeElement) continue;
      const rect = candidate.getBoundingClientRect(); const dx = rect.left + rect.width / 2 - cx; const dy = rect.top + rect.height / 2 - cy;
      const forward = dx * direction[0] + dy * direction[1];
      if (forward <= 1) continue;
      const cross = Math.abs(dx * direction[1] - dy * direction[0]);
      const score = forward + cross * 1.65;
      if (score < bestScore) { best = candidate; bestScore = score; }
    }
    if (best) { event.preventDefault(); best.focus({ preventScroll: true }); }
  }, [closePanel, isOpen, tv]);

  useEffect(() => {
    if (!isOpen && restoreFocus.current) {
      restoreFocus.current = false;
      requestAnimationFrame(() => openButtonRef.current?.focus?.());
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handler = event => { if (event.key === "Escape") { event.stopPropagation(); closePanel(); } };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [closePanel, isOpen]);

  const suppliedCount = vibe?.stats?.comments ?? vibe?.comment_count;
  const count = suppliedCount == null || !Number.isFinite(Number(suppliedCount)) ? null : Number(suppliedCount);
  return <section ref={rootRef} className={rootClass} data-layout={layout} aria-label="Vibe and comments" onKeyDown={handleRemoteNavigation}>
    <div className="fvc-stage" data-video-ratio={portrait ? "9:16" : "16:9"}>
      <div className="fvc-player">{player}</div>
      {!isOpen && <button ref={openButtonRef} className="fvc-open" type="button" onClick={openPanel} aria-expanded="false" aria-label={count == null ? "Open comments" : `Open ${count} comments`}>Comments {count != null && <span>{Number(count).toLocaleString()}</span>}</button>}
    </div>
    {isOpen && <CommentsPanel vibe={vibe} controller={controller} onClose={closePanel} count={count} mobile={mobile} tv={tv} theme={theme}/>}
  </section>;
}

export { CommentsPanel as FounderVibeCommentsPanel };
