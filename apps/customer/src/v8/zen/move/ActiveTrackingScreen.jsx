import { useEffect, useRef, useState } from "react";
import { ZCard, ZBtn, ZNote, ZSteps, ZPreviewBanner } from "../ZenKit.jsx";
import { fetchMoveActivityDetail, moveActivityDetailPath } from "./moveActivity.mjs";
import { Screen, RouteMap, PinBoxes, SAFETY_MSG, useMove } from "./moveCore.jsx";

export function TRACK01(props) {
  const { ctx } = useMove();
  return <PreviewTracking key={`${ctx.sessionBoundary || "guest"}:${props.params?.provider ? "provider" : "customer"}:${props.params?.code || "list"}`} {...props} />;
}
function PreviewTracking({ go, back, params, say }) {
  const { act, ctx, activity, refresh } = useMove();
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const isCurrent = () => {
    try { return mounted.current && ctx.isCurrentBoundary?.(ctx.sessionBoundary) === true && ctx.isLiveInstance?.() === true; }
    catch { return false; }
  };
  const [record, setRecord] = useState(null), [rows, setRows] = useState([]);
  const [error, setError] = useState(""), [loading, setLoading] = useState(true), [revision, retry] = useState(0);
  const [pin, setPin] = useState("");
  const isCustomerList = !params?.provider && !params?.code;
  const activityItem = params?.activityItem;
  const returnedDetailPath = params?.code && activityItem?.code === params.code
    ? moveActivityDetailPath(activityItem, "synthetic_request")
    : null;
  const path = params?.provider && !params?.code
    ? "/api/v8/move/provider/requests"
    : params?.code
      ? returnedDetailPath || `/api/v8/move/requests/${encodeURIComponent(params.code)}`
      : "/api/v8/move/requests/active";
  useEffect(() => {
    if (isCustomerList) {
      const source = activity?.syntheticRequests;
      setRecord(null);
      setRows(source?.status === "ready" ? source.items : []);
      setError(source?.status === "error" ? source.error : "");
      setLoading(!source || source.status === "loading");
      return undefined;
    }

    if (returnedDetailPath && activityItem) {
      let live = true;
      setLoading(true);
      setError("");
      fetchMoveActivityDetail(ctx, activityItem, "synthetic_request").then((result) => {
        if (!live || !isCurrent()) return;
        if (result.status === "ready") setRecord(result.detail);
        else setError(result.error || "This preview request could not be resumed.");
        setRows([]);
        setLoading(false);
      });
      return () => { live = false; };
    }

    let live = true; setLoading(true); setError("");
    act(path, undefined, "GET").then(r => {
      if (!live || !isCurrent()) return;
      if (!r.ok) { setError(r.error); setRecord(null); setRows([]); }
      else { setRecord(r.json.request || null); setRows(r.json.requests || []); }
      setLoading(false);
    });
    return () => { live = false; };
  }, [act, activity?.syntheticRequests, ctx, isCustomerList, path, returnedDetailPath, activityItem, revision]);
  const cancel = async () => {
    const r = await act(`${path}/cancel`, { synthetic_preview: true });
    if (!isCurrent()) return;
    if (!r.ok) setError(r.error); else retry(n => n + 1);
  };
  const providerAction = async (code, action) => {
    const r = await act(`/api/v8/move/requests/${encodeURIComponent(code)}/${action}`, { synthetic_preview:true, pickup_pin:pin, delivery_pin:pin });
    if (!isCurrent()) return;
    if (!r.ok) setError(r.error); else { setPin(""); go("TRACK01", {code,provider:true}); }
  };
  return <Screen id="TRACK01" kicker="MOVE · PREVIEW REQUESTS" title="Active Services" onBack={back} needsData={false}>{() => <>
    <ZPreviewBanner>Synthetic internal test workflow. No real driver, delivery, dispatch, payment or live GPS is arranged.</ZPreviewBanner>
    {loading && <ZCard aria-busy="true">Loading preview requests…</ZCard>}
    {error && <ZNote kind="err">{error}</ZNote>}
    <ZBtn kind="sec" onClick={() => isCustomerList ? refresh(true) : retry(n => n + 1)}>Refresh status</ZBtn>
    {!params?.code && <ZBtn kind="sec" onClick={() => go("TRACK01", {provider:!params?.provider})}>{params?.provider ? "My customer requests" : "Approved synthetic provider desk"}</ZBtn>}
    {record ? <>
      <ZSteps steps={["requested", "assigned", "in_transit", "completed"]} current={Math.max(0, ["requested", "assigned", "in_transit", "completed"].indexOf(record.state))} />
      <ZCard><h2>{record.category} · {record.state}</h2><p>{record.code}</p>{record.scheduled_at && <p>Scheduled test: {new Date(record.scheduled_at).toLocaleString()}</p>}</ZCard>
      <RouteMap from={record.pickup} to={record.destination} pill="Synthetic preview" />
      {record.pickup_pin && <ZCard><p>Synthetic pickup verification PIN</p><PinBoxes value={record.pickup_pin} /></ZCard>}
      <ZBtn kind="sec" onClick={() => say(SAFETY_MSG)}>Emergency SOS</ZBtn>
      <ZBtn kind="sec" onClick={() => say("Sharing private preview request tracking is unavailable.")}>Share Status</ZBtn>
      <ZCard><h3>Confirmed test events</h3>{(record.events || []).map((event,i) => <p key={i}>{event.state} · {new Date(event.at).toLocaleString()}</p>)}</ZCard>
      {record.delivery_pin && <ZCard><p>Synthetic delivery verification PIN: {record.delivery_pin}</p></ZCard>}
      {params?.provider && ["assigned","in_transit"].includes(record.state) && <ZCard><label>Parcel verification PIN (if required)<input aria-label="Parcel verification PIN" value={pin} onChange={e => setPin(e.target.value)} inputMode="numeric" /></label><ZBtn onClick={() => providerAction(record.code,record.state === "assigned" ? "start" : "complete")}>{record.state === "assigned" ? "Start synthetic transit" : "Complete synthetic request"}</ZBtn></ZCard>}
      {!["completed","cancelled"].includes(record.state) && <ZBtn kind="sec" onClick={cancel}>Cancel synthetic request</ZBtn>}
    </> : !loading && !error && <ZCard>{rows.length ? rows.map(r => <div key={r.code}><ZBtn kind="sec" onClick={() => go("TRACK01", { code:r.code,provider:params?.provider,activityItem:r })}>{r.category} · {r.state}</ZBtn>{params?.provider && r.state === "requested" && <ZBtn onClick={() => providerAction(r.code,"accept")}>Accept synthetic request</ZBtn>}</div>) : <p>No active preview requests. Create a synthetic request from a Move transport form.</p>}</ZCard>}
  </>}</Screen>;
}
export const M18 = TRACK01;
