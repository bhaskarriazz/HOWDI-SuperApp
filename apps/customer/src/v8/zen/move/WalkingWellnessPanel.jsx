import { useEffect, useRef, useState } from "react";
import { ZBtn, ZCard, ZField, ZInput, ZNote } from "../ZenKit.jsx";
import { localDateKey, weekDateKeys } from "../myTime.mjs";
import { readWalkingLog, updateWalkingLog, walkingEntry, walkingLogKey } from "./walkingLog.mjs";

const today = () => localDateKey();
const blank = () => ({ date: today(), kind: "walk", minutes: "", steps: "" });
const describe = (entry) => entry.kind === "rest" ? "Rest day" : [
  entry.minutes == null ? null : `${entry.minutes.toLocaleString()} min`,
  entry.steps == null ? null : `${entry.steps.toLocaleString()} steps`,
].filter(Boolean).join(" · ");

export default function WalkingWellnessPanel({ accountKey, sessionEpoch, isCurrentSession, readOnly = false }) {
  const key = walkingLogKey(accountKey);
  let active = false;
  try { active = Boolean(key && sessionEpoch != null && isCurrentSession?.()); } catch { /* Fail closed. */ }
  if (!active) return <ZCard>Sign in to open your walking log.</ZCard>;

  return <WalkingLog key={JSON.stringify([key, sessionEpoch])} storageKey={key}
    isCurrentSession={isCurrentSession} readOnly={readOnly} />;
}

function WalkingLog({ storageKey, isCurrentSession, readOnly }) {
  const [snapshot, setSnapshot] = useState(null);
  const [draft, setDraft] = useState(blank);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const live = useRef(null);
  const fence = useRef(isCurrentSession);
  fence.current = isCurrentSession;
  const canWrite = Boolean(globalThis.navigator?.locks?.request) && !readOnly;

  function current(mount) {
    try { return Boolean(mount && mount === live.current && fence.current()); } catch { return false; }
  }

  function load(mount) {
    try {
      if (!current(mount)) return;
      setSnapshot(readWalkingLog(window.localStorage, storageKey));
    } catch {
      setSnapshot(null);
      setError("This browser couldn't read the log. Saved entries were left intact.");
    }
  }

  useEffect(() => {
    const mount = {};
    live.current = mount;
    load(mount);
    return () => { live.current = null; };
  }, [storageKey]);

  function change(field, value) {
    setDraft((previous) => ({ ...previous, [field]: value }));
    setError("");
    setNotice("");
  }

  function reset() {
    setDraft(blank());
    setEditing(null);
    setDeleting(null);
  }

  async function persist(entries, message) {
    if (busy || !snapshot || !canWrite) return;
    const mount = live.current;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await navigator.locks.request(storageKey, () => {
        if (!current(mount)) return null;
        const saved = updateWalkingLog(window.localStorage, storageKey, snapshot.raw, entries);
        return { saved, next: readWalkingLog(window.localStorage, storageKey) };
      });
      if (!current(mount) || !result) return;
      setSnapshot(result.next);
      if (!result.saved) {
        setError("The log changed in another tab. Review the refreshed history and try again.");
        reset();
        return;
      }
      reset();
      setNotice(message);
    } catch {
      if (live.current === mount) setError("This browser couldn't save the change. Try again.");
    } finally {
      if (live.current === mount) setBusy(false);
    }
  }

  function save(event) {
    event.preventDefault();
    try {
      const next = walkingEntry(draft);
      const others = snapshot.entries.filter(({ date }) => date !== editing);
      if (others.some(({ date }) => date === next.date)) {
        setError("This date already has an entry. Edit it from the history.");
        return;
      }
      void persist([...others, next], editing ? "Entry updated on this device." : "Entry saved on this device.");
    } catch (reason) {
      setError(reason.message);
    }
  }

  const entries = snapshot?.entries ?? [];
  const week = weekDateKeys(today());
  const thisWeek = entries.filter(({ date }) => week.includes(date));
  const walks = thisWeek.filter(({ kind }) => kind === "walk");
  const restDays = thisWeek.length - walks.length;

  const total = (field, label) => {
    const values = walks.map((entry) => entry[field]).filter((value) => value != null);
    return values.length ? `${values.reduce((sum, value) => sum + value, 0).toLocaleString()} ${label} logged` : `No ${label} logged`;
  };

  return <section aria-label="Walking and wellness log" style={{ display: "grid", gap: 12 }}>
    <ZCard>
      <h2>Walking and wellness log</h2>
      <ZNote>Self-reported and saved in this browser for this account. No phone sensors or cross-device sync.</ZNote>
      {error && <ZNote kind="err">{error}</ZNote>}
      {notice && <ZNote>{notice}</ZNote>}
      {!snapshot && (error
        ? <ZBtn onClick={() => { setError(""); load(live.current); }}>Retry loading history</ZBtn>
        : <p role="status">Loading walking history…</p>)}
      {snapshot && !canWrite && <ZNote>{readOnly ? "Weekly summary" : "This browser cannot safely save changes. History is read only."}</ZNote>}
    </ZCard>
    {snapshot && canWrite && <ZCard>
      <form onSubmit={save} style={{ display: "grid", gap: 10 }}>
        <h3>{editing ? "Edit entry" : "Record a day"}</h3>
        <ZField label="Date"><ZInput type="date" required max={today()} value={draft.date}
          onChange={(event) => change("date", event.target.value)} disabled={busy} /></ZField>
        <ZField label="Entry type"><select className="zk-input" value={draft.kind}
          onChange={(event) => change("kind", event.target.value)} disabled={busy}>
          <option value="walk">Walking</option><option value="rest">Rest day</option>
        </select></ZField>
        {draft.kind === "walk" && <>
          <ZField label="Walking minutes"><ZInput type="number" inputMode="numeric" min="1" max="1440"
            value={draft.minutes} onChange={(event) => change("minutes", event.target.value)} disabled={busy} /></ZField>
          <ZField label="Steps"><ZInput type="number" inputMode="numeric" min="1"
            value={draft.steps} onChange={(event) => change("steps", event.target.value)} disabled={busy} /></ZField>
        </>}
        <ZBtn type="submit" disabled={busy}>{editing ? "Save changes" : "Save entry"}</ZBtn>
        {editing && <ZBtn kind="sec" onClick={reset} disabled={busy}>Cancel edit</ZBtn>}
      </form>
    </ZCard>}
    {snapshot && <ZCard>
      <h3>This week</h3>
      <p>{walks.length} walking {walks.length === 1 ? "day" : "days"} · {restDays} rest {restDays === 1 ? "day" : "days"}</p>
      <p>{total("minutes", "minutes")} · {total("steps", "steps")}</p>
      <p>Rest days are counted separately from walking. Dates without an entry stay unlogged.</p>
    </ZCard>}
    {snapshot && !readOnly && <ZCard>
      <h3>History</h3>
      {!entries.length && <p>No days recorded yet.</p>}
      {entries.length > 0 && <ul>
        {entries.map((entry) => <li key={entry.date}>
          <p><time dateTime={entry.date}>{entry.date}</time> · {describe(entry)}</p>
          {canWrite && <div style={{ display: "grid", gap: 8 }}>
            <ZBtn kind="sec" full={false} disabled={busy} aria-label={`Edit entry for ${entry.date}`}
              onClick={() => { setEditing(entry.date); setDeleting(null); setDraft({ ...entry, minutes: entry.minutes ?? "", steps: entry.steps ?? "" }); setNotice(""); setError(""); }}>Edit</ZBtn>
            {deleting === entry.date ? <>
              <p>Delete this entry from this browser?</p>
              <ZBtn kind="danger" full={false} disabled={busy} onClick={() =>
                void persist(entries.filter(({ date }) => date !== entry.date), "Entry deleted from this device.")}>Confirm deletion</ZBtn>
              <ZBtn kind="sec" full={false} disabled={busy} onClick={() => setDeleting(null)}>Cancel deletion</ZBtn>
            </> : <ZBtn kind="sec" full={false} disabled={busy} aria-label={`Delete entry for ${entry.date}`}
              onClick={() => setDeleting(entry.date)}>Delete</ZBtn>}
          </div>}
        </li>)}
      </ul>}
    </ZCard>}
  </section>;
}
