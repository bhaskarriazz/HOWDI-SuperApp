import { useEffect, useRef, useState } from "react";
import { ZBtn, ZCard, ZCheck, ZField, ZInput, ZList, ZNote, ZRow } from "../zen/ZenKit.jsx";
import {
  loadOccasions, newOccasion, occasionWrite, OCCASION_AUDIENCES, OCCASION_TYPES, prepareOccasionSave, strongVersion,
} from "./celebrateToday.mjs";

function current(check) {
  try { return typeof check === "function" && Boolean(check()); } catch { return false; }
}

export default function CelebrateToday({
  sessionKey, isCurrentSession, request, ownerApiReady = false, sharingReady = false, resolveOwnerVersion,
}) {
  if (typeof sessionKey !== "string" || !sessionKey || !current(isCurrentSession)) {
    return <ZNote kind="lock">Sign in to manage your important dates.</ZNote>;
  }
  const ready = ownerApiReady === true && typeof request === "function";
  const canShare = ready && sharingReady === true;
  return <OwnerEditor key={JSON.stringify([sessionKey, ready, canShare])}
    {...{ isCurrentSession, request, ready, canShare, resolveOwnerVersion }} />;
}

function OwnerEditor({ isCurrentSession, request, ready, canShare, resolveOwnerVersion }) {
  const host = useRef(null);
  host.current = { isCurrentSession, request, resolveOwnerVersion };
  const pending = useRef(null);
  const operation = useRef(null);
  const versions = useRef(new Map());
  const [items, setItems] = useState(null);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [reloadRequired, setReloadRequired] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function run(task, onSuccess, onError) {
    if (pending.current || !current(host.current.isCurrentSession)) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError("");
    setNotice("");
    const live = () => pending.current === controller && !controller.signal.aborted && current(host.current.isCurrentSession);
    try {
      const result = await task(host.current.request, controller.signal);
      if (live()) onSuccess(result);
    } catch (reason) {
      if (live()) onError(reason);
    } finally {
      if (live()) setBusy(false);
      if (pending.current === controller) pending.current = null;
    }
  }

  function reload() {
    if (!ready) return;
    setItems(null);
    void run(loadOccasions, (records) => {
      versions.current.clear();
      for (const record of records) {
        let version;
        try { version = strongVersion(host.current.resolveOwnerVersion?.(record.ref)); } catch { /* Read without edit. */ }
        if (version) versions.current.set(record.ref, version);
      }
      setItems(records);
      operation.current = null;
      setUncertain(false);
      setReloadRequired(false);
      setDraft(null);
    }, (reason) => setError(reason?.status === 401
      ? "Sign in again to view your important dates."
      : "Important dates are temporarily unavailable. Try loading them again."));
  }

  useEffect(() => {
    reload();
    return () => {
      pending.current?.abort();
      pending.current = null;
      operation.current = null;
    };
  }, [ready]);

  function change(field, value) {
    setDraft((previous) => {
      const next = { ...previous, [field]: value };
      if (field === "type" && value === "birthday") next.recurrence = "annual";
      if (next.recurrence === "annual") next.year = "";
      if (field === "type" && value !== "milestone") next.label = "";
      if (field === "audience") next.share_consent = false;
      return next;
    });
    setError("");
  }

  function cancel() {
    operation.current = null;
    setDraft(null);
    setError("");
    setNotice("");
  }

  function save(event) {
    event.preventDefault();
    if (!ready || !items || !draft || reloadRequired || pending.current || !current(host.current.isCurrentSession)) return;
    try {
      operation.current ??= prepareOccasionSave({
        fields: occasionWrite(draft, { sharingReady: canShare }),
        ref: draft.ref, version: versions.current.get(draft.ref), operationKey: globalThis.crypto.randomUUID(),
      });
    } catch (reason) {
      setError(reason?.message || "This browser could not prepare a safe save.");
      return;
    }
    void run(operation.current, ({ record, version }) => {
      if (version) versions.current.set(record.ref, version);
      else versions.current.delete(record.ref);
      setItems((previous) => [record, ...previous.filter(({ ref }) => ref !== record.ref)]);
      operation.current = null;
      setUncertain(false);
      setDraft(null);
      setNotice("Occasion saved.");
    }, (reason) => {
      if ([400, 401, 403, 404, 409, 412, 429].includes(reason?.status)) {
        operation.current = null;
        setUncertain(false);
        const stale = [401, 403, 404, 409, 412].includes(reason.status);
        setReloadRequired(stale);
        if (stale) setItems(null);
        if (reason.status === 401 || reason.status === 403 || reason.status === 404) setDraft(null);
        setError(reason.status === 401 ? "Sign in again to manage important dates."
          : stale ? "This change could not be applied. Reload your important dates."
          : "The service rejected this save. Check the details and try again.");
      } else {
        setUncertain(true);
        setError("HOWDI could not confirm the save. Retry the same request or reload saved dates.");
      }
    });
  }

  return <section aria-label="Celebrate Today important dates">
    <ZCard>
      <h2>Celebrate Today</h2>
      <p>Important dates are private unless you choose an audience and confirm sharing.</p>
      {!ready && <ZNote>Saving and loading important dates are unavailable until the owner service is ready.</ZNote>}
      <p>Wishes and reminders are unavailable.</p>
      {notice && <p role="status">{notice}</p>}
      {error && <ZNote kind="err">{error}</ZNote>}
      {busy && <p role="status">{draft ? "Saving occasion…" : "Loading important dates…"}</p>}
      {ready && !busy && (!items || reloadRequired || uncertain)
        && <ZBtn kind="sec" onClick={reload}>Reload saved dates</ZBtn>}
      {(!ready || items) && !draft && <ZBtn disabled={busy} onClick={() => {
        setError(""); setNotice(""); setDraft(newOccasion());
      }}>Add an occasion</ZBtn>}
    </ZCard>
    {items?.length === 0 && <p>No saved occasions yet.</p>}
    {items?.length > 0 && <ZList>{items.map((item) => {
      const title = item.label || OCCASION_TYPES[item.type];
      const editable = !draft && !busy && versions.current.has(item.ref) && !item.wishes_enabled && !item.reminders_enabled;
      const details = `${item.month}/${item.day}${item.year == null ? "" : `/${item.year}`} · ${OCCASION_AUDIENCES[item.audience]}`;
      return <ZRow key={item.ref} title={title} sub={details}
        right={editable ? <ZBtn kind="sec" full={false} onClick={() => {
          setError(""); setNotice(""); setDraft({ ...item, label: item.label ?? "", year: item.year ?? "", share_consent: false });
        }} aria-label={`Edit ${title}`}>Edit</ZBtn>
          : !draft && !busy ? "Editing unavailable" : null} />;
    })}</ZList>}
    {draft && <ZCard>
      <h3>{draft.ref ? "Edit occasion" : "New occasion"}</h3>
      <form onSubmit={save}>
        <fieldset disabled={busy || uncertain || reloadRequired}>
          <legend>Occasion details</legend>
          <ZField label="Occasion type"><select className="zk-input" value={draft.type} onChange={(e) => change("type", e.target.value)}>
            {Object.entries(OCCASION_TYPES).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
          </select></ZField>
          {draft.type === "milestone" && <ZField label="Milestone name (optional)">
            <ZInput value={draft.label} maxLength={80} onChange={(e) => change("label", e.target.value)} />
          </ZField>}
          {draft.type !== "birthday" ? <ZField label="Repeats"><select className="zk-input" value={draft.recurrence}
            onChange={(e) => change("recurrence", e.target.value)}>
            <option value="annual">Every year</option><option value="once">One time</option>
          </select></ZField> : <p>Birthdays repeat each year using only month and day.</p>}
          <ZField label="Month"><ZInput required type="number" min="1" max="12" value={draft.month}
            onChange={(e) => change("month", e.target.value)} /></ZField>
          <ZField label="Day"><ZInput required type="number" min="1" max="31" value={draft.day}
            onChange={(e) => change("day", e.target.value)} /></ZField>
          {draft.type !== "birthday" && draft.recurrence === "once" && <ZField label="Year">
            <ZInput required type="number" min="1900" max="9999" value={draft.year} onChange={(e) => change("year", e.target.value)} />
          </ZField>}
          <ZField label="Time zone"><ZInput required value={draft.time_zone} maxLength={100}
            onChange={(e) => change("time_zone", e.target.value)} /></ZField>
          <ZField label="Audience"><select className="zk-input" value={draft.audience} onChange={(e) => change("audience", e.target.value)}>
            {Object.entries(OCCASION_AUDIENCES).map(([value, label]) => <option value={value} key={value}
              disabled={value !== "only_me" && !canShare}>{label}</option>)}
          </select></ZField>
          {!canShare && <p>Sharing is currently unavailable.</p>}
          {draft.audience !== "only_me" && <ZCheck checked={draft.share_consent}
            onChange={(checked) => change("share_consent", checked)}>I agree to share with this audience.</ZCheck>}
        </fieldset>
        <ZBtn type="submit" disabled={!ready || !items || busy || reloadRequired || (draft.audience !== "only_me" && !draft.share_consent)}>
          {uncertain ? "Retry same save" : "Save occasion"}
        </ZBtn>
        <ZBtn kind="sec" disabled={busy || uncertain} onClick={cancel}>Cancel edit</ZBtn>
      </form>
    </ZCard>}
  </section>;
}
