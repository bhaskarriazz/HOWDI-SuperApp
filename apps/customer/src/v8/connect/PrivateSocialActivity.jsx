import { useEffect, useRef, useState } from "react";
import { ZBtn, ZCard, ZChips, ZField, ZInput, ZList, ZNote, ZRow } from "../zen/ZenKit.jsx";
import { filterByPostDate, loadPrivateSocialActivity } from "./privateSocialActivity.mjs";

const tabs = [["posts", "My posts"], ["saved", "Saved posts"]];

function sessionIsCurrent(check) {
  try { return typeof check === "function" && Boolean(check()); } catch { return false; }
}

export default function PrivateSocialActivity({ accountKey, sessionEpoch, isCurrentSession, api, onOpen }) {
  if (typeof accountKey !== "string" || !accountKey.trim() || sessionEpoch == null ||
      !sessionIsCurrent(isCurrentSession)) {
    return <ZNote kind="lock">Sign in to view your posts and saves.</ZNote>;
  }
  if (typeof api !== "function" || typeof onOpen !== "function") {
    return <ZNote>Social activity is unavailable here.</ZNote>;
  }
  return <Activity key={JSON.stringify([accountKey, sessionEpoch])} api={api}
    isCurrentSession={isCurrentSession} onOpen={onOpen} />;
}

function Activity({ api, isCurrentSession, onOpen }) {
  const [tab, setTab] = useState("posts");
  const [day, setDay] = useState("");
  const [version, setVersion] = useState(0);
  const [state, setState] = useState({ status: "loading" });
  const host = useRef(null);
  host.current = { api, isCurrentSession };

  useEffect(() => {
    const controller = new AbortController();
    const current = () => !controller.signal.aborted && sessionIsCurrent(host.current.isCurrentSession);
    if (current()) {
      loadPrivateSocialActivity(host.current.api, controller.signal).then((data) => {
        if (current()) setState({ status: "ready", data });
      }).catch((error) => {
        if (current()) setState({ status: error?.status === 401 ? "signedOut" : "error" });
      });
    }
    return () => controller.abort();
  }, [version]);

  const retry = () => { setState({ status: "loading" }); setVersion((value) => value + 1); };
  const rows = state.status === "ready" ? filterByPostDate(state.data[tab], day) : [];
  return <section aria-label="Private social activity">
    <ZCard>
      <h2>Your social activity</h2>
      <p>Recent posts and currently visible saves. Date filters use the post’s creation date in your device time zone.</p>
      <ZChips items={tabs} value={tab} onChange={setTab} />
      <ZField label="Post creation date"><ZInput type="date" value={day} onChange={(event) => setDay(event.target.value)} /></ZField>
      {day && <ZBtn kind="sec" full={false} onClick={() => setDay("")}>Clear date</ZBtn>}
    </ZCard>
    {state.status === "loading" && <p role="status">Loading posts and saves…</p>}
    {state.status === "signedOut" && <ZNote kind="lock">Sign in again to view your posts and saves.</ZNote>}
    {state.status === "error" && <ZCard>
      <ZNote kind="err">Couldn't load your posts and saves.</ZNote>
      <ZBtn kind="sec" onClick={retry}>Try again</ZBtn>
    </ZCard>}
    {state.status === "ready" && (rows.length
      ? <ZList>{rows.map(({ route, kind, publicKey, title, createdAt }) => <ZRow
          key={publicKey} title={title} sub={createdAt == null ? undefined : new Date(createdAt).toLocaleDateString()}
          onClick={() => { if (sessionIsCurrent(isCurrentSession)) onOpen({ route, kind, publicKey }); }} chev />)}</ZList>
      : <p>{day ? "No matching posts in the recent results." : tab === "posts" ? "No recent published posts." : "No saved posts are currently available."}</p>)}
  </section>;
}
