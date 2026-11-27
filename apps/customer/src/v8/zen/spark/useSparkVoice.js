import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { isCurrent, recognitionFailure, recognitionTranscript } from "./sparkMascotLogic.mjs";

const IDLE = { phase: "idle", caption: "", transcript: "" };
const ACTIVE = new Set(["permission", "listening", "transcribing"]);
const MAX_LISTEN_MS = 30_000;
const FINISH_MS = 4_000;

export function useSparkVoice(ctx, onTranscript) {
  const live = useRef(ctx);
  live.current = ctx;
  const recognition = useRef(null);
  const speech = useRef(null);
  const [voice, setVoice] = useState(IDLE);
  const [speaking, setSpeaking] = useState(false);
  const [speechActive, setSpeechActive] = useState(false);
  const [hasSpeech, setHasSpeech] = useState(false);

  const stopSpeech = () => {
    if (!speech.current) return;
    speech.current.onstart = speech.current.onend = speech.current.onerror = null;
    speech.current = null;
    window.speechSynthesis?.cancel();
    setSpeaking(false);
    setSpeechActive(false);
  };
  const releaseMic = (run, abort) => {
    if (recognition.current !== run) return;
    recognition.current = null;
    clearTimeout(run.timeout);
    const mic = run.mic;
    mic.onaudiostart = mic.onaudioend = mic.onresult = mic.onend = mic.onerror = null;
    if (abort) {
      try { mic.abort(); } catch { /* Already ended. */ }
    }
  };

  useLayoutEffect(() => () => {
    if (recognition.current) releaseMic(recognition.current, true);
    if (speech.current) {
      speech.current.onstart = speech.current.onend = speech.current.onerror = null;
      speech.current = null;
      window.speechSynthesis?.cancel();
    }
  }, []);
  useEffect(() => {
    const synth = window.speechSynthesis;
    const update = () => setHasSpeech(Boolean(window.SpeechSynthesisUtterance && synth?.getVoices().some((voice) => voice.localService)));
    const offline = () => {
      if (recognition.current) releaseMic(recognition.current, true);
      stopSpeech();
      setVoice({ ...IDLE, phase: "unavailable", caption: "You’re offline. Voice input stopped. You can still edit text." });
    };
    const online = () => setVoice((value) => value.phase === "unavailable" ? IDLE : value);
    update();
    synth?.addEventListener?.("voiceschanged", update);
    const hide = () => {
      if (recognition.current) {
        releaseMic(recognition.current, true);
        setVoice({ ...IDLE, caption: "Voice input stopped while Spark was hidden." });
      }
      stopSpeech();
    };
    const visibility = () => { if (document.hidden) hide(); };
    window.addEventListener?.("pagehide", hide);
    document.addEventListener?.("visibilitychange", visibility);
    window.addEventListener?.("offline", offline);
    window.addEventListener?.("online", online);
    return () => {
      synth?.removeEventListener?.("voiceschanged", update);
      window.removeEventListener?.("pagehide", hide);
      document.removeEventListener?.("visibilitychange", visibility);
      window.removeEventListener?.("offline", offline);
      window.removeEventListener?.("online", online);
    };
  }, []);

  const startMic = () => {
    if (recognition.current || !isCurrent(ctx, live.current) || navigator.onLine === false) return;
    stopSpeech();
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      setVoice({ ...IDLE, phase: "unsupported", caption: "Voice input is unavailable in this browser. Type your request instead." });
      return;
    }

    let mic;
    try { mic = new Recognition(); }
    catch (error) { setVoice({ ...IDLE, ...recognitionFailure(error.name) }); return; }
    const run = { mic, origin: ctx, final: "", finishing: false, timeout: null };
    const current = () => {
      if (recognition.current !== run) return false;
      if (isCurrent(run.origin, live.current) && navigator.onLine !== false) return true;
      releaseMic(run, true);
      setVoice(IDLE);
      return false;
    };
    const fail = (code) => {
      if (!current()) return;
      releaseMic(run, true);
      setVoice({ ...IDLE, ...recognitionFailure(code) });
    };
    recognition.current = run;
    mic.continuous = false;
    mic.interimResults = true;
    mic.lang = document.documentElement.lang || navigator.language || "en";
    mic.onaudiostart = () => {
      if (current() && !run.finishing) setVoice({ ...IDLE, phase: "listening", caption: "Listening…" });
    };
    mic.onaudioend = () => {
      if (current()) setVoice((value) => ({ ...value, phase: "transcribing", caption: "Finishing transcription…" }));
    };
    mic.onresult = ({ results }) => {
      if (!current()) return;
      run.final = recognitionTranscript(Array.from(results || []).filter((result) => result.isFinal));
      setVoice((value) => ({ ...value, transcript: recognitionTranscript(results) }));
    };
    mic.onerror = (event) => fail(event.error);
    mic.onend = () => {
      if (!current()) return;
      releaseMic(run, false);
      if (!run.final) {
        setVoice({ ...IDLE, ...recognitionFailure("no-speech") });
        return;
      }
      onTranscript(run.final);
      setVoice({ ...IDLE, caption: "Transcript added. Review it before sending." });
    };
    run.timeout = setTimeout(() => fail("timeout"), MAX_LISTEN_MS);
    setVoice({ ...IDLE, phase: "permission", caption: "Waiting for microphone permission…" });
    try { mic.start(); } catch (error) { fail(error.name); }
  };

  const stopMic = () => {
    const run = recognition.current;
    if (!run) return;
    if (voice.phase === "permission" || run.finishing || !isCurrent(run.origin, live.current)) {
      releaseMic(run, true);
      setVoice({ ...IDLE, caption: "Voice input stopped." });
      return;
    }
    run.finishing = true;
    clearTimeout(run.timeout);
    run.timeout = setTimeout(() => {
      releaseMic(run, true);
      if (isCurrent(run.origin, live.current)) setVoice({ ...IDLE, ...recognitionFailure("timeout") });
    }, FINISH_MS);
    setVoice((value) => ({ ...value, phase: "transcribing", caption: "Finishing transcription…" }));
    try { run.mic.stop(); }
    catch { releaseMic(run, true); setVoice({ ...IDLE, caption: "Voice input stopped. You can type your request." }); }
  };

  const read = (text) => {
    if (!text || !isCurrent(ctx, live.current) || !hasSpeech || recognition.current) return;
    stopSpeech();
    const preferred = document.documentElement.lang || navigator.language || "en";
    const voices = window.speechSynthesis.getVoices().filter((voice) => voice.localService);
    const selected = voices.find((voice) => voice.lang === preferred)
      || voices.find((voice) => voice.lang.split("-")[0] === preferred.split("-")[0]);
    if (!selected) {
      setVoice({ ...IDLE, caption: "Read aloud is unavailable in this language." });
      return;
    }
    const utterance = new window.SpeechSynthesisUtterance(text);
    utterance.voice = selected;
    utterance.lang = selected.lang;
    const finish = () => {
      if (speech.current !== utterance) return;
      speech.current = null;
      setSpeaking(false);
      setSpeechActive(false);
    };
    utterance.onstart = () => {
      if (speech.current !== utterance) return;
      if (!isCurrent(ctx, live.current)) { stopSpeech(); return; }
      setSpeaking(true);
    };
    utterance.onend = finish;
    utterance.onerror = () => {
      if (speech.current !== utterance) return;
      finish();
      if (isCurrent(ctx, live.current)) setVoice({ ...IDLE, caption: "Read aloud couldn’t start." });
    };
    speech.current = utterance;
    try { window.speechSynthesis.speak(utterance); }
    catch { utterance.onerror(); }
    // Expose Stop even while the browser is preparing the selected voice.
    if (speech.current === utterance) setSpeechActive(true);
  };

  return { ...voice, micActive: ACTIVE.has(voice.phase), speaking, speechActive, hasSpeech, startMic, stopMic, read, stopSpeech };
}
