import { useEffect, useState } from "react";
import { ZCard, ZBtn, ZNote, ZSteps, ZPreviewBanner } from "../ZenKit.jsx";
import { Screen, RouteMap, PinBoxes, SAFETY_MSG, useMove } from "./moveCore.jsx";

export function TRACK01(props) {
  const { ctx } = useMove();
  return <PreviewTracking key={`${ctx.sessionBoundary || "guest"}:${props.params?.code || "list"}`} {...props} />;
}
function PreviewTracking({ go, back, params, say }) {
  const { act } = useMove();
  const [record, setRecord] = useState(null), [rows, setRows] = useState([]);
  const [error, setError] = useState(""), [loading, setLoading] = useState(true), [revision, retry] = useState(0);
  const path = "/api/v8/move/requests" + (params?.code ? `/${encodeURIComponent(params.code)}` : "");
  useEffect(() => {
    let live = true; setLoading(true); setError("");
    act(path, undefined, "GET").then(r => {
      if (!live) return;
      if (!r.ok) { setError(r.error); setRecord(null); setRows([]); }
      else { setRecord(r.json.request || null); setRows(r.json.requests || []); }
      setLoading(false);
    });
    return () => { live = false; };
  }, [act, path, revision]);
  const cancel = async () => {
    const r = await act(`${path}/cancel`, { synthetic_preview: true });
    if (!r.ok) setError(r.error); else retry(n => n + 1);
  };
  return <Screen id="TRACK01" kicker="MOVE · PREVIEW REQUESTS" title="Active Services" onBack={back} needsData={false}>{() => <>
    <ZPreviewBanner>Synthetic internal test workflow. No real driver, delivery, dispatch, payment or live GPS is arranged.</ZPreviewBanner>
    {loading && <ZCard aria-busy="true">Loading preview requests…</ZCard>}
    {error && <ZNote kind="err">{error}</ZNote>}
    <ZBtn kind="sec" onClick={() => retry(n => n + 1)}>Refresh status</ZBtn>
    {record ? <>
      <ZSteps steps={["requested", "assigned", "in_transit", "completed"]} current={Math.max(0, ["requested", "assigned", "in_transit", "completed"].indexOf(record.state))} />
      <ZCard><h2>{record.category} · {record.state}</h2><p>{record.code}</p>{record.scheduled_at && <p>Scheduled test: {new Date(record.scheduled_at).toLocaleString()}</p>}</ZCard>
      <RouteMap from={record.pickup} to={record.destination} pill="Synthetic preview" />
      {record.pickup_pin && <ZCard><p>Synthetic pickup verification PIN</p><PinBoxes value={record.pickup_pin} /></ZCard>}
      <ZBtn kind="sec" onClick={() => say(SAFETY_MSG)}>Emergency SOS</ZBtn>
      <ZBtn kind="sec" onClick={() => say("Sharing private preview request tracking is unavailable.")}>Share Status</ZBtn>
      <ZCard><h3>Confirmed test events</h3>{(record.events || []).map((event,i) => <p key={i}>{event.state} · {new Date(event.at).toLocaleString()}</p>)}</ZCard>
      {!["completed","cancelled"].includes(record.state) && <ZBtn kind="sec" onClick={cancel}>Cancel synthetic request</ZBtn>}
    </> : !loading && !error && <ZCard>{rows.length ? rows.map(r => <ZBtn key={r.code} kind="sec" onClick={() => go("TRACK01", { code:r.code })}>{r.category} · {r.state}</ZBtn>) : <p>No active preview requests. Create a synthetic request from a Move transport form.</p>}</ZCard>}
  </>}</Screen>;
}
export const M18 = TRACK01;
