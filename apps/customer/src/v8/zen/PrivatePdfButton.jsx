import { useLayoutEffect, useRef, useState } from "react";
import { ZBtn, ZI } from "./ZenKit.jsx";
import { downloadPrivatePdf } from "./privatePdf.mjs";
import { moduleSessionKey, moduleSessionReady } from "./sessionRequest.mjs";

export function PrivatePdfButton(props) {
  const { ctx, path, spaceCode } = props;
  if (!ctx?.user || !moduleSessionReady(ctx) || !path) return null;
  const scope = JSON.stringify([moduleSessionKey(ctx), path, spaceCode]);
  return <DownloadAction key={scope} {...props} />;
}

function DownloadAction({ ctx, path, filename, spaceCode, children, kind = "sec", disabled = false }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const pending = useRef(null);
  useLayoutEffect(() => () => {
    pending.current?.abort();
    pending.current = null;
  }, []);

  const download = async () => {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setMessage("");
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      await downloadPrivatePdf(ctx, path, filename, { spaceCode, signal: controller.signal });
    } catch (error) {
      if (pending.current !== controller || !moduleSessionReady(ctx)) return;
      setMessage(controller.signal.aborted ? "The download took too long. Try again."
        : error.status ? error.message : "The document could not be downloaded. Try again.");
    } finally {
      clearTimeout(timer);
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
      }
    }
  };
  return <span>
    <ZBtn kind={kind} icon={ZI.download} full={false} disabled={busy || disabled} onClick={download}>
      {busy ? "Downloading…" : children}
    </ZBtn>
    {message && <span role="alert" style={{ display: "block", maxWidth: "10rem", whiteSpace: "normal" }}>{message}</span>}
  </span>;
}
