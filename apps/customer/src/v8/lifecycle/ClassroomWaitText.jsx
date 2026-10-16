import { useEffect, useRef, useState } from "react";
import { messageFor } from "./messages.js";
import { classroomMessageKey } from "./machine.js";
import { useConnection } from "./useLifecycle.js";
import "./lifecycle.css";

// Learn live class: one honest line under the teacher tile.
// We only know what the classroom connection tells us (waiting / reconnecting / teacher left); we never guess WHY.
// Returns the existing text (fallback) for every state this component does not own.
export default function ClassroomWaitText({ rtcState, networkQuality = "", fallback = "" }) {
  const conn = useConnection();
  const since = useRef({ state: null, at: 0 });
  const [, tick] = useState(0);
  if (since.current.state !== rtcState) since.current = { state: rtcState, at: Date.now() };
  useEffect(() => {
    if (rtcState !== "waiting") return undefined;
    const t = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(t);
  }, [rtcState]);
  const key = classroomMessageKey({ rtcState, waitedMs: Date.now() - since.current.at, networkQuality, online: conn.online });
  if (!key) return <p>{fallback}</p>;
  const m = messageFor(key);
  return <p className="lc-class" role="status" data-lc-state={key}>{m.text}</p>;
}
