import { useEffect, useState } from "react";
import { ZI } from "../ZenKit.jsx";
import "./spark-compact-snowman.css";

const LABELS = {
  idle: "Ready to help", permission: "Waiting for permission", listening: "Listening…",
  transcribing: "Transcribing…", thinking: "Thinking…", responding: "Responding…",
  unsupported: "Type your request", unavailable: "Voice unavailable", denied: "Type your request", error: "Try again",
};

export function SparkCompactSnowman({ state = "idle", responseKey, speaking = false, showStatus = false }) {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    setSettled(false);
    if (state !== "responding" || speaking) return undefined;
    const timer = setTimeout(() => setSettled(true), 1800);
    return () => clearTimeout(timer);
  }, [state, speaking, responseKey]);
  const phase = settled && state === "responding" ? "idle" : state;
  return <><span className="spark-snowman" data-spark-mascot={phase} aria-hidden="true">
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
  </span>{showStatus && <span className="spark-assistant-state" role="status">{LABELS[phase]}</span>}</>;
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
