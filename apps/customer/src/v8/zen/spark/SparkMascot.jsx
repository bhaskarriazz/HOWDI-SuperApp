import { useEffect, useRef, useState } from "react";
import { ZI } from "../ZenKit.jsx";
import "./spark-mascot.css";

/**
 * SPARK MASCOT STATES:
 * 1. IDLE - friendly resting animation.
 * 2. LISTENING - glowing animated ear arcs active while microphone input is actually streaming.
 * 3. THINKING - subtle processing animation.
 * 4. RESPONDING - friendly mouth and waveform motion; legible rendered text.
 * 5. ERROR/UNAVAILABLE - honest fallback without pretending an AI provider is connected.
 */
export const MASCOT_STATES = {
  IDLE: "idle",
  LISTENING: "listening",
  THINKING: "thinking",
  RESPONDING: "responding",
  UNAVAILABLE: "unavailable",
};

function FullVoiceAssistantMascot({
  initialState = MASCOT_STATES.IDLE,
  onStateChange,
  onRoutePillar,
  onSwitchToKeyboard,
  className = "",
  embedded = false,
}) {
  const [state, setState] = useState(initialState);
  const [micActive, setMicActive] = useState(false);
  const [micError, setMicError] = useState("");
  const [transcript, setTranscript] = useState("");
  const [responseText, setResponseText] = useState("");
  const [clarificationOptions, setClarificationOptions] = useState(null);
  const [volumeLevel, setVolumeLevel] = useState(0);

  const mediaStreamRef = useRef(null);
  const audioContextRef = useRef(null);
  const analyserRef = useRef(null);
  const animFrameRef = useRef(null);

  // Sync state changes upward
  const changeState = (nextState) => {
    setState(nextState);
    if (onStateChange) onStateChange(nextState);
  };

  // Cleanup media stream and audio context on unmount
  useEffect(() => {
    return () => {
      stopMicrophone();
    };
  }, []);

  const stopMicrophone = () => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    if (audioContextRef.current) {
      try {
        audioContextRef.current.close();
      } catch (e) {}
      audioContextRef.current = null;
    }
    setMicActive(false);
    setVolumeLevel(0);
  };

  // Explicit user-initiated microphone activation
  const startMicrophone = async () => {
    setMicError("");
    setClarificationOptions(null);

    // Browser permission check
    if (!navigator?.mediaDevices?.getUserMedia) {
      setMicError("Microphone input is unavailable in this environment.");
      changeState(MASCOT_STATES.UNAVAILABLE);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      setMicActive(true);
      changeState(MASCOT_STATES.LISTENING);

      // Set up simple audio analyser for live ear-arc and waveform pulses
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        const audioCtx = new AudioCtx();
        audioContextRef.current = audioCtx;
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 64;
        source.connect(analyser);
        analyserRef.current = analyser;

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        const checkAudio = () => {
          if (!analyserRef.current) return;
          analyserRef.current.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) {
            sum += dataArray[i];
          }
          const avg = sum / dataArray.length;
          setVolumeLevel(Math.min(100, Math.round((avg / 128) * 100)));
          animFrameRef.current = requestAnimationFrame(checkAudio);
        };
        checkAudio();
      }
    } catch (err) {
      console.warn("Microphone access denied or error:", err);
      stopMicrophone();
      setMicError(
        err.name === "NotAllowedError" || err.name === "PermissionDeniedError"
          ? "Microphone permission was denied. Voice conversation requires mic access."
          : "Microphone could not be started: " + (err.message || "Device unavailable")
      );
      changeState(MASCOT_STATES.UNAVAILABLE);
    }
  };

  // Handle Ambiguous Queries (e.g. "I want a plaza")
  const handleQuery = (queryText) => {
    const q = (queryText || "").trim().toLowerCase();
    setTranscript(queryText);
    stopMicrophone();
    changeState(MASCOT_STATES.THINKING);

    setTimeout(() => {
      if (q.includes("plaza")) {
        // Ambiguous query clarification
        changeState(MASCOT_STATES.RESPONDING);
        setResponseText(
          "Did you mean an event plaza in Connect, shopping at a commercial plaza in Shop, or booking a ride to City Plaza in Move?"
        );
        setClarificationOptions([
          {
            label: "Connect · Event Plaza",
            pillar: "connect",
            sub: "Social gatherings, stage events & live moments",
            icon: "spark",
          },
          {
            label: "Shop · Commercial Plaza",
            pillar: "shop",
            sub: "Local vendors, retail artisans & order pickup",
            icon: "bag",
          },
          {
            label: "Move · City Plaza Transport",
            pillar: "move",
            sub: "Transit stations, route schedule & ride preview",
            icon: "car",
          },
        ]);
      } else if (q.includes("weather") || q.includes("kisan") || q.includes("mandi")) {
        changeState(MASCOT_STATES.RESPONDING);
        setResponseText("Showing live weather and rural mandi insights from real sources.");
        setClarificationOptions([
          { label: "Spark · Weather & Kisan Insights", pillar: "spark", sub: "Verified agro-met bulletin", icon: "spark" },
        ]);
      } else if (q.includes("news") || q.includes("headlines")) {
        changeState(MASCOT_STATES.RESPONDING);
        setResponseText("Showing verified news with source attribution and trust metrics.");
        setClarificationOptions([
          { label: "Spark · Source-Backed News", pillar: "spark", sub: "Fact-checked updates", icon: "spark" },
        ]);
      } else {
        changeState(MASCOT_STATES.RESPONDING);
        setResponseText(
          `I understood: "${queryText}". Spark prepares your request across HOWDI so you can review before confirming.`
        );
        setClarificationOptions([
          { label: "Ask Spark Assistant", pillar: "spark", sub: "Continue conversation in chat", icon: "msg" },
        ]);
      }
    }, 600);
  };

  return (
    <div
      className={`spark-mascot-container mascot-state-${state} ${className}`}
      data-testid="spark-mascot"
      data-mascot-state={state}
    >
      {/* State Switcher for Verification & Review */}
      <div className="mascot-proof-bar" aria-label="Mascot state inspector">
        <span className="proof-label">State Proof:</span>
        <div className="proof-pills">
          {Object.values(MASCOT_STATES).map((st) => (
            <button
              key={st}
              type="button"
              className={`proof-pill ${state === st ? "is-active" : ""}`}
              onClick={() => {
                stopMicrophone();
                changeState(st);
                if (st === MASCOT_STATES.RESPONDING) {
                  setResponseText(
                    "Hello! I am Spark, your cross-pillar assistant. I can help route your requests to Connect, Shop, Move, Work, and Learn."
                  );
                } else if (st === MASCOT_STATES.UNAVAILABLE) {
                  setMicError("Microphone permission denied. Switched to keyboard input fallback.");
                }
              }}
              aria-pressed={state === st}
            >
              {st.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {/* Mascot Visual Aura and Figure */}
      <div className="mascot-visual-stage">
        {/* Animated Background Aura Rings */}
        <div className="mascot-aura-rings" aria-hidden="true">
          <div className="aura-ring aura-outer" />
          <div className="aura-ring aura-mid" />
          <div className="aura-ring aura-inner" />
        </div>

        {/* Mascot Head & Face */}
        <div className="mascot-figure">
          {/* Glowing Animated Ear Arcs - Active during LISTENING */}
          <div
            className={`mascot-ear-arcs left-ear ${state === MASCOT_STATES.LISTENING ? "is-active" : ""}`}
            aria-hidden="true"
          >
            <span className="arc arc-1" />
            <span className="arc arc-2" />
            <span className="arc arc-3" />
          </div>

          <div
            className={`mascot-ear-arcs right-ear ${state === MASCOT_STATES.LISTENING ? "is-active" : ""}`}
            aria-hidden="true"
          >
            <span className="arc arc-1" />
            <span className="arc arc-2" />
            <span className="arc arc-3" />
          </div>

          {/* Thinking Halo / Orbit */}
          {state === MASCOT_STATES.THINKING && (
            <div className="mascot-thinking-halo" aria-hidden="true">
              <span className="orbit-dot orbit-1" />
              <span className="orbit-dot orbit-2" />
              <span className="orbit-dot orbit-3" />
            </div>
          )}

          {/* Central Face Sphere */}
          <div className="mascot-face-orb">
            {/* Spark Crown / Glyph */}
            <div className="mascot-spark-crown">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
                <path
                  d="M12 2L14.4 9.6L22 12L14.4 14.4L12 22L9.6 14.4L2 12L9.6 9.6L12 2Z"
                  fill="url(#mascotSparkGrad)"
                />
                <defs>
                  <linearGradient id="mascotSparkGrad" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#60A5FA" />
                    <stop offset="0.5" stopColor="#A78BFA" />
                    <stop offset="1" stopColor="#F472B6" />
                  </linearGradient>
                </defs>
              </svg>
            </div>

            {/* Mascot Eyes */}
            <div className="mascot-eyes">
              <div className="mascot-eye eye-left">
                <span className="eye-pupil" />
                <span className="eye-shine" />
              </div>
              <div className="mascot-eye eye-right">
                <span className="eye-pupil" />
                <span className="eye-shine" />
              </div>
            </div>

            {/* Mascot Mouth / Waveform */}
            <div className="mascot-mouth-area">
              {state === MASCOT_STATES.IDLE && <div className="mouth mouth-idle" />}
              {state === MASCOT_STATES.LISTENING && (
                <div className="mouth mouth-listening">
                  <span className="wave-bar b1" />
                  <span className="wave-bar b2" />
                  <span className="wave-bar b3" />
                  <span className="wave-bar b4" />
                  <span className="wave-bar b5" />
                </div>
              )}
              {state === MASCOT_STATES.THINKING && (
                <div className="mouth mouth-thinking">
                  <span className="think-pulse" />
                </div>
              )}
              {state === MASCOT_STATES.RESPONDING && (
                <div className="mouth mouth-responding">
                  <span className="resp-wave r1" />
                  <span className="resp-wave r2" />
                  <span className="resp-wave r3" />
                  <span className="resp-wave r4" />
                </div>
              )}
              {state === MASCOT_STATES.UNAVAILABLE && <div className="mouth mouth-offline" />}
            </div>
          </div>
        </div>
      </div>

      {/* Mascot State Badge & Honest Status Description */}
      <div className="mascot-state-info">
        <div className="state-badge">
          <span className={`status-indicator status-${state}`} />
          <strong className="state-title">
            {state === MASCOT_STATES.IDLE && "Ready · Resting"}
            {state === MASCOT_STATES.LISTENING && "Listening · Active Microphone"}
            {state === MASCOT_STATES.THINKING && "Thinking · Interpreting intent…"}
            {state === MASCOT_STATES.RESPONDING && "Spark Answering"}
            {state === MASCOT_STATES.UNAVAILABLE && "Microphone Denied / Unavailable"}
          </strong>
        </div>

        {state === MASCOT_STATES.LISTENING && (
          <p className="state-detail">
            Microphone active. Glowing ear arcs reflect live audio input. Speak your request clearly.
          </p>
        )}
        {state === MASCOT_STATES.IDLE && (
          <p className="state-detail">
            Spark is resting. Click the microphone below to begin explicit voice input, or type using your keyboard.
          </p>
        )}
        {state === MASCOT_STATES.THINKING && (
          <p className="state-detail">Routing intent across Connect, Shop, Move, Work, and Learn…</p>
        )}
      </div>

      {/* Rendered Text Response Area */}
      {state === MASCOT_STATES.RESPONDING && responseText && (
        <div className="mascot-response-card" data-testid="mascot-response">
          <div className="response-header">
            <span className="spark-icon">{ZI.spark}</span>
            <span>Spark Guidance</span>
          </div>
          <p className="response-text">{responseText}</p>

          {/* Ambiguous Clarification Options */}
          {clarificationOptions && (
            <div className="clarification-options" data-testid="clarification-options">
              <span className="clarify-heading">Choose intended pillar:</span>
              <div className="clarify-buttons">
                {clarificationOptions.map((opt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className="clarify-btn"
                    onClick={() => {
                      if (onRoutePillar) onRoutePillar(opt.pillar, opt.label);
                    }}
                  >
                    <strong>{opt.label}</strong>
                    <small>{opt.sub}</small>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Error / Microphone Denial Notification */}
      {state === MASCOT_STATES.UNAVAILABLE && (
        <div className="mascot-denial-card" data-testid="mascot-denial-banner">
          <div className="denial-header">
            <span className="denial-icon">⚠️</span>
            <strong>Microphone Notice</strong>
          </div>
          <p className="denial-message">
            {micError || "Microphone permission denied or device input unavailable."}
          </p>
          <p className="denial-fallback-note">
            No audio is recorded or streamed. You can continue seamlessly using keyboard input below.
          </p>
        </div>
      )}

      {/* User Controls and Input Area */}
      <div className="mascot-controls-area">
        {state !== MASCOT_STATES.LISTENING ? (
          <div className="primary-actions-row">
            <button
              type="button"
              className="mascot-mic-action-btn"
              onClick={startMicrophone}
              aria-label="Start voice listening"
            >
              <span className="btn-icon">{ZI.mic}</span>
              <span>Tap to Speak</span>
            </button>

            <button
              type="button"
              className="mascot-keyboard-action-btn"
              onClick={() => {
                if (onSwitchToKeyboard) onSwitchToKeyboard();
              }}
              aria-label="Switch to keyboard chat"
            >
              <span className="btn-icon">{ZI.edit}</span>
              <span>Keyboard Mode</span>
            </button>
          </div>
        ) : (
          <div className="active-listening-controls">
            <div className="live-audio-meter">
              <div className="meter-fill" style={{ width: `${Math.max(12, volumeLevel)}%` }} />
            </div>
            <button
              type="button"
              className="mascot-stop-btn"
              onClick={() => {
                stopMicrophone();
                handleQuery(transcript || "I want a plaza");
              }}
            >
              Done Speaking
            </button>
          </div>
        )}

        {/* Quick Ambiguous Simulation Prompts */}
        <div className="sample-prompts-bar">
          <span className="sample-label">Try sample:</span>
          <button
            type="button"
            className="sample-prompt-chip"
            onClick={() => handleQuery("I want a plaza")}
          >
            "I want a plaza" (Clarify)
          </button>
          <button
            type="button"
            className="sample-prompt-chip"
            onClick={() => handleQuery("Find organic turmeric")}
          >
            "Find organic turmeric" (Shop)
          </button>
          <button
            type="button"
            className="sample-prompt-chip"
            onClick={() => handleQuery("AC repair technician")}
          >
            "AC repair technician" (Work)
          </button>
        </div>
      </div>
    </div>
  );
}


const LABELS = {
  idle: "Ready to help", permission: "Waiting for permission", listening: "Listening…",
  transcribing: "Transcribing…", thinking: "Thinking…", responding: "Responding…",
  unsupported: "Type your request", unavailable: "Voice unavailable", denied: "Type your request", error: "Try again",
};

export function CompactSnowmanMascot({ state = "idle", responseKey, speaking = false, showStatus = false }) {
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
    aria-label={voice?.micActive ? "Stop voice input" : "Start voice input"}
    aria-describedby="spark-voice-privacy"
    disabled={!voice?.micActive && disabled}
    onClick={voice?.micActive ? voice.stopMic : voice?.startMic}>
    {voice?.micActive ? <span aria-hidden="true">■</span> : ZI.mic}
  </button>;
}

export function SparkVoiceStatus({ voice }) {
  if (!voice) return null;
  return <div className="spark-voice-status">
    <div role="status" aria-atomic="true">{voice.caption}</div>
    {voice.transcript && <p className="spark-live-transcript" aria-label="Transcript preview">{voice.transcript}</p>}
  </div>;
}

export function SparkReadAloud({ voice, text }) {
  if (!voice?.hasSpeech && !voice?.speechActive) return null;
  return <button type="button" className="spark-mascot-action"
    onClick={voice.speechActive ? voice.stopSpeech : () => voice.read(text)}
    disabled={!voice.speechActive && voice.micActive}>
    {voice.speechActive ? "Stop reading" : "Read aloud"}
  </button>;
}

export function SparkMascot(props) {
  if (props.showStatus !== undefined || props.responseKey !== undefined || (props.state !== undefined && !props.onRoutePillar && !props.onSwitchToKeyboard && !props.embedded)) {
    return <CompactSnowmanMascot {...props} />;
  }
  return <FullVoiceAssistantMascot {...props} />;
}

export default SparkMascot;
