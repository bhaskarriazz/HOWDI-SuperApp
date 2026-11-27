import { useEffect, useState } from "react";
import { ZI } from "../ZenKit.jsx";
import "./spark-mascot.css";

export function SparkMascot({ state = "idle", responseKey, speaking = false }) {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    setSettled(false);
    if (state !== "responding" || speaking) return undefined;
    const timer = setTimeout(() => setSettled(true), 1800);
    return () => clearTimeout(timer);
  }, [state, speaking, responseKey]);
  return <span className="spark-snowman" data-spark-mascot={settled && state === "responding" ? "idle" : state} aria-hidden="true">
    <span className="snow-orbit" />
    <span className="snow-character">
      <span className="snow-ear snow-left" /><span className="snow-ear snow-right" />
      <span className="snow-body"><i /><i /></span>
      <span className="snow-arm snow-left" /><span className="snow-arm snow-right" />
      <span className="snow-head">
        <i className="snow-eye snow-left" /><i className="snow-eye snow-right" />
        <i className="snow-cheek snow-left" /><i className="snow-cheek snow-right" />
        <i className="snow-nose" /><i className="snow-smile" />
      </span>
      <span className="snow-scarf" />
    </span>
  </span>;
}

export function SparkMicButton({ voice, className, disabled }) {
  return <button type="button" className={className}
    aria-label={voice.micActive ? "Stop voice input" : "Start voice input"}
    aria-describedby="spark-voice-privacy"
    disabled={!voice.micActive && disabled}
    onClick={voice.micActive ? voice.stopMic : voice.startMic}>
    {voice.micActive ? <span aria-hidden="true">■</span> : ZI.mic}
  </button>;
}

export function SparkVoiceStatus({ voice }) {
  return <div className="spark-voice-status">
    <p id="spark-voice-privacy">Voice input uses your browser’s speech service. Review the transcript before sending.</p>
    <div role="status" aria-atomic="true">{voice.caption}</div>
    {voice.transcript && <p className="spark-live-transcript" aria-label="Transcript preview">{voice.transcript}</p>}
  </div>;
}

export function SparkReadAloud({ voice, text }) {
  if (!voice.hasSpeech && !voice.speechActive) return null;
  return <button type="button" className="spark-mascot-action"
    onClick={voice.speechActive ? voice.stopSpeech : () => voice.read(text)}
    disabled={!voice.speechActive && voice.micActive}>
    {voice.speechActive ? "Stop reading" : "Read aloud"}
  </button>;
}
