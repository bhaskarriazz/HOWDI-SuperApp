// SP10 uses the already-installed QR encoder for an on-device text/URL utility only.
// No account data, payment payload, API route, or persistent browser storage is involved.
import { useEffect, useRef, useState } from "react";
import { ZPage } from "../ZenKit.jsx";
import { SparkSectionNav } from "./SparkNews.jsx";
import "./spark-utilities.css";

const MAX_TEXT_LENGTH = 2048;

export function SP10({ go, back }) {
  const [text, setText] = useState("");
  const [qr, setQr] = useState("");
  const [state, setState] = useState("idle");
  const [error, setError] = useState("");
  const sequence = useRef(0);
  useEffect(() => () => { sequence.current++; }, []);

  const updateText = (value) => {
    sequence.current++;
    setText(value);
    setQr("");
    setError("");
    setState("idle");
  };

  const generate = async (event) => {
    event.preventDefault();
    const value = text.trim();
    if (!value || value.length > MAX_TEXT_LENGTH || state === "loading") return;
    const current = ++sequence.current;
    setState("loading"); setQr(""); setError("");
    try {
      const module = await import("qrcode");
      const encoder = module.default || module;
      const image = await encoder.toDataURL(value, { margin: 2, width: 440, errorCorrectionLevel: "M" });
      if (current !== sequence.current) return;
      setQr(image); setState("ready");
    } catch {
      if (current !== sequence.current) return;
      setState("error"); setError("This text could not fit in a QR code. Shorten it and try again.");
    }
  };

  const clear = () => updateText("");
  const overLimit = text.length > MAX_TEXT_LENGTH;

  return <div className="spark-utilities-screen">
    <ZPage title="Everyday utilities" kicker="SPARK · UTILITIES" sub="Small, useful tools that work without sending your input to a service." onBack={back} className="spark-utilities-page">
      <SparkSectionNav active="utilities" go={go} />
      <header className="spark-utilities-lead">
        <span className="spark-utilities-mark" aria-hidden="true">✦</span>
        <div><span className="spark-utilities-overline">SPARK TOOLKIT</span><h2>Helpful tools, with clear boundaries.</h2><p>Use the working HOWDI destinations below. Provider-dependent services stay unavailable until their contracts are verified.</p></div>
      </header>
      <div className="spark-utilities-layout">
        <section className="spark-qr-card" aria-labelledby="spark-qr-title">
          <div className="spark-qr-head"><span className="spark-qr-icon" aria-hidden="true">▦</span><div><span className="spark-utilities-label">ON THIS DEVICE</span><h3 id="spark-qr-title">Make a QR code</h3></div><span className="spark-qr-chip">No account needed</span></div>
          <form onSubmit={generate}>
            <label className="spark-qr-label" htmlFor="spark-qr-text">Text or URL</label>
            <textarea id="spark-qr-text" value={text} maxLength={MAX_TEXT_LENGTH} onChange={(event) => updateText(event.target.value)} placeholder="Type or paste text to encode" rows={4} aria-describedby="spark-qr-help spark-qr-count" />
            <div className="spark-qr-hints"><small id="spark-qr-help">The QR code contains exactly what you enter. Check links before sharing.</small><small id="spark-qr-count">{text.length}/{MAX_TEXT_LENGTH}</small></div>
            {error && <p className="spark-qr-error" role="alert">{error}</p>}
            <div className="spark-qr-actions"><button type="submit" className="spark-qr-primary" disabled={!text.trim() || overLimit || state === "loading"}>{state === "loading" ? "Creating…" : "Create QR code"}</button><button type="button" className="spark-qr-clear" onClick={clear} disabled={!text && !qr}>Clear</button></div>
          </form>
          {state === "ready" && qr && <div className="spark-qr-output" role="status"><img src={qr} alt="QR code generated from your text" data-qr-output="true" /><div><b>Created on this device</b><small>Your text was not uploaded or saved.</small><a href={qr} download="howdi-qr.png">Download PNG</a></div></div>}
          {state === "loading" && <p className="spark-qr-progress" role="status">Creating your QR code on this device…</p>}
        </section>
        <aside className="spark-utilities-side">
          <button type="button" className="spark-utility-link" onClick={() => go("SP09")}><span className="spark-utility-glyph" aria-hidden="true">☀</span><span><b>Weather & Kisan</b><small>Read your saved Kisan area; forecasts and market data are unavailable.</small></span><span aria-hidden="true">›</span></button>
          <button type="button" className="spark-utility-link" onClick={() => go("SP08")}><span className="spark-utility-glyph" aria-hidden="true">知</span><span><b>Learn & knowledge</b><small>Open existing Learn and SmartView routes; structured research sources are unavailable.</small></span><span aria-hidden="true">›</span></button>
          <section className="spark-utilities-gated" role="status"><span className="spark-utilities-label">PROVIDER SERVICES</span><h3>More tools are not connected</h3><p>Weather, plant identification, transit data, food lookup, PIN lookup, holidays and public-domain books need verified providers, attribution, terms, quotas and caching rules.</p><small>No sample service results are shown.</small></section>
        </aside>
      </div>
      <p className="spark-utilities-privacy">QR generation is local and temporary. It does not use HPay or initiate a transaction. Leaving Spark clears the text and generated code.</p>
    </ZPage>
  </div>;
}

export default SP10;
