// Q-012-A4: the server-backed draft state shared by WEB-008 (page editor) and WBD-001 (desktop website editor).
// A draft is held only for the exact account + organisation + code it was loaded for (S.studioScopeKey). Nothing is stored in the browser.
import { useEffect, useRef, useState } from "react";
import { tryAction } from "./siteStudioView.mjs";
import * as S from "./siteStudioApi.mjs";

const EMPTY = Object.freeze({ scope: null, status: "idle" });

export function useStudioDraft({ ctx, space, code, user }) {
  const apiRef = useRef(ctx.api); apiRef.current = ctx.api;
  const scope = user && space && code ? S.studioScopeKey(user, space, code) : null;
  const [st, setSt] = useState(EMPTY);
  const [tick, setTick] = useState(0);
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine !== false);
  const [showHistory, setShowHistory] = useState(false);
  // Until this scope's own draft arrives, the view is "loading": another scope's state is never shown.
  const view = scope && st.scope === scope ? st : scope ? { scope, status: "loading" } : EMPTY;
  const dirty = view.dirty === true;

  useEffect(() => {
    const up = () => setOnline(true), down = () => setOnline(false);
    window.addEventListener("online", up); window.addEventListener("offline", down);
    return () => { window.removeEventListener("online", up); window.removeEventListener("offline", down); };
  }, []);

  useEffect(() => {
    if (!scope) return undefined;
    let live = true;
    setSt({ scope, status: "loading" });
    setShowHistory(false);
    S.apiLoadDraft(apiRef.current, space, code).then((item) => {
      if (!live) return;
      const parsed = S.parseDraftItem(item);
      setSt(parsed
        ? { scope, status: "ready", code, revision: parsed.revision, saved: parsed.draft, draft: parsed.draft, dirty: false, busy: false, error: "", note: "", versions: null, versionsStatus: "idle", versionsError: "" }
        : { scope, status: "error", error: "This draft could not be read. Reload to try again." });
    }, (e) => { if (live) setSt({ scope, status: "error", error: S.messageFor(e) }); });
    return () => { live = false; };
  }, [scope, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  const edit = (command) => {
    if (view.status !== "ready") return { ok: false, message: "Wait for the draft to load." };
    const r = tryAction(view.draft, command);
    if (!r.ok) { setSt((p) => (p.scope === scope ? { ...p, error: r.message } : p)); return { ok: false, message: r.message }; }
    setSt((p) => (p.scope === scope && p.draft ? { ...p, draft: r.draft, dirty: true, error: "", note: "" } : p));
    return { ok: true };
  };

  const save = async () => {
    if (view.status !== "ready" || !view.dirty || view.busy) return;
    const sent = view.draft; const expected = view.revision; const s = scope;
    setSt((p) => (p.scope === s ? { ...p, busy: true, error: "", note: "" } : p));
    try {
      const item = await S.apiSaveDraft(apiRef.current, space, { code, expectedRevision: expected, draft: sent });
      const parsed = S.parseDraftItem({ code, revision: item?.revision, draft: item?.draft });
      if (!parsed) throw new Error("unreadable");
      setSt((p) => {
        if (p.scope !== s) return p;
        const unchanged = p.draft === sent;
        return { ...p, busy: false, revision: parsed.revision, saved: parsed.draft, draft: unchanged ? parsed.draft : p.draft, dirty: !unchanged,
          note: unchanged ? "Saved to your account." : "Saved. You kept editing, so the newest changes are still unsaved." };
      });
    } catch (e) {
      setSt((p) => (p.scope === s ? { ...p, busy: false, error: S.messageFor(e) } : p));
    }
  };

  const discard = () => setSt((p) => (p.scope === scope && p.saved ? { ...p, draft: p.saved, dirty: false, error: "", note: "Unsaved changes discarded." } : p));
  const reload = () => setTick((n) => n + 1);

  const loadVersions = async () => {
    const s = scope;
    setSt((p) => (p.scope === s ? { ...p, versionsStatus: "loading", versionsError: "" } : p));
    try {
      const rows = await S.apiListVersions(apiRef.current, space, code);
      setSt((p) => (p.scope === s ? { ...p, versions: rows, versionsStatus: "ready" } : p));
    } catch (e) {
      setSt((p) => (p.scope === s ? { ...p, versionsStatus: "error", versionsError: S.messageFor(e) } : p));
    }
  };

  // Saves a version of the saved draft. `noteText` is optional; a note the server would refuse is reported and nothing is sent.
  // Resolves true only when the server confirmed the checkpoint.
  const checkpoint = async (noteText) => {
    if (view.status !== "ready" || view.dirty || view.busy) return false;
    const s = scope;
    const n = S.checkpointNote(typeof noteText === "string" ? noteText : "");
    if (n.error) { setSt((p) => (p.scope === s ? { ...p, error: n.error, note: "" } : p)); return false; }
    setSt((p) => (p.scope === s ? { ...p, busy: true, error: "", note: "" } : p));
    try {
      await S.apiCheckpoint(apiRef.current, space, { code, note: n.note });
      setSt((p) => (p.scope === s ? { ...p, busy: false, note: n.note ? `Checkpoint “${n.note}” saved to version history.` : "Checkpoint saved to version history." } : p));
      loadVersions();
      return true;
    } catch (e) {
      setSt((p) => (p.scope === s ? { ...p, busy: false, error: S.messageFor(e) } : p));
      return false;
    }
  };

  const restore = async (number) => {
    if (view.status !== "ready" || view.dirty || view.busy) return;
    const s = scope;
    setSt((p) => (p.scope === s ? { ...p, busy: true, error: "", note: "" } : p));
    try {
      const item = await S.apiRestore(apiRef.current, space, { code, number, expectedRevision: view.revision });
      const parsed = S.parseDraftItem({ code, revision: item?.revision, draft: item?.draft });
      if (!parsed) throw new Error("unreadable");
      setSt((p) => (p.scope === s ? { ...p, busy: false, revision: parsed.revision, saved: parsed.draft, draft: parsed.draft, dirty: false, versions: null, versionsStatus: "idle",
        note: `Restored version ${number}. The draft from before the restore was kept as version ${item.backup_version}.` } : p));
      loadVersions();
    } catch (e) {
      setSt((p) => (p.scope === s ? { ...p, busy: false, error: S.messageFor(e) } : p));
    }
  };

  return { view, scope, dirty, online, showHistory, setShowHistory, edit, save, discard, reload, loadVersions, checkpoint, restore };
}
