import React from "react";
import { useModalFocus } from "./useModalFocus.js";
import introMp4 from "../assets/intro/howdi-intro.mp4";
import introWebm from "../assets/intro/howdi-intro.webm";
import introPoster from "../assets/intro/howdi-intro-poster.jpg";

// First-open brand intro (founder-supplied animation, 2026-10-15): plays once right after install, then the app continues
// exactly as before (the app is already mounted underneath, so nothing waits on it). Skippable at any time.
// Replays only if the stored flag is cleared or the URL has ?intro=1 (for review). Honours Reduce motion by showing the still
// ribbon for a moment instead of the video. No backend involved; the "seen" flag is device-local.
export const INTRO_KEY = "howdiIntroSeen";

export function introAlreadySeen() {
  try {
    if (new URLSearchParams(window.location.search).get("intro") === "1") return false;
    if (new URLSearchParams(window.location.search).get("auth")) return true;
    return window.localStorage.getItem(INTRO_KEY) === "1";
  } catch {
    return true; // storage blocked: never trap the person behind an intro
  }
}

function markSeen() {
  try { window.localStorage.setItem(INTRO_KEY, "1"); } catch { /* ignore */ }
}

const STALL_MS = 4000; // video never started (slow network or blocked): carry on to the app
export const GLOW_MS = 520; // video finished on its own: soft blue/cyan glow from the last logo frame into the app (400-600 ms)

export default function HowdiLaunchIntro({ children }) {
  const trap = useModalFocus();
  const [show, setShow] = React.useState(() => !introAlreadySeen());
  const [leaving, setLeaving] = React.useState(false);
  const [muted, setMuted] = React.useState(true);
  const [playing, setPlaying] = React.useState(false);
  const videoRef = React.useRef(null);
  const skipRef = React.useRef(null);
  const reduce = React.useMemo(
    () => typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    [],
  );

  const doneRef = React.useRef(false);
  // finish("natural") = the video ended by itself: play the short glow hand-off. Anything else (Skip, Esc, video error,
  // stall, reduced motion) enters the app IMMEDIATELY with no forced animation. The app is already mounted underneath and the
  // overlay stops taking pointer events at once, so the glow never delays entry.
  const finish = React.useCallback((how) => {
    if (doneRef.current) return;
    doneRef.current = true;
    markSeen();
    if (how === "natural" && !reduce) {
      setLeaving(true);
      window.setTimeout(() => setShow(false), GLOW_MS + 40);
    } else {
      setShow(false);
    }
  }, [reduce]);

  React.useEffect(() => {
    if (!show) return undefined;
    skipRef.current && skipRef.current.focus({ preventScroll: true });
    const onKey = (e) => { if (e.key === "Escape") finish(); };
    window.addEventListener("keydown", onKey);
    const t = window.setTimeout(() => { if (reduce || !playing) finish(); }, reduce ? 1400 : STALL_MS);
    return () => { window.removeEventListener("keydown", onKey); window.clearTimeout(t); };
  }, [show, reduce, playing, finish]);

  return (
    <>
      {children}
      {show && (
        <div
          ref={trap}
          className={`howdi-intro${leaving ? " glow" : ""}`}
          role="dialog"
          aria-modal={leaving ? undefined : "true"}
          aria-hidden={leaving ? "true" : undefined}
          aria-label="Welcome to HOWDI"
        >
          <style>{`
            .howdi-intro{position:fixed;inset:0;z-index:2147483646;display:grid;place-items:center;overflow:hidden;background:radial-gradient(ellipse at 50% 45%,#0a2a52 0%,#04152b 70%,#020b17 100%);opacity:1}
            .howdi-intro-glow{position:absolute;left:50%;top:50%;width:150vmax;height:150vmax;margin:-75vmax 0 0 -75vmax;border-radius:50%;pointer-events:none;opacity:0;transform:scale(.2);background:radial-gradient(circle,rgba(150,225,255,.95) 0%,rgba(92,200,255,.6) 14%,rgba(47,140,255,.35) 30%,rgba(47,140,255,0) 58%)}
            .howdi-intro.glow{pointer-events:none;animation:howdiIntroOut ${GLOW_MS}ms ease-in forwards}
            .howdi-intro.glow .howdi-intro-glow{animation:howdiIntroGlow ${GLOW_MS}ms cubic-bezier(.2,.7,.2,1) forwards}
            .howdi-intro.glow .howdi-intro-bar,.howdi-intro.glow .howdi-intro-word{opacity:0;transition:opacity 120ms ease}
            @keyframes howdiIntroOut{0%,30%{opacity:1}100%{opacity:0}}
            @keyframes howdiIntroGlow{0%{opacity:0;transform:scale(.2)}35%{opacity:1}100%{opacity:0;transform:scale(1)}}
            .howdi-intro-video,.howdi-intro-still{width:100%;height:100%;object-fit:cover;display:block}
            @media (max-aspect-ratio:1/1){
              .howdi-intro-video,.howdi-intro-still{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:155vw;height:auto;max-width:none;object-fit:contain;-webkit-mask-image:linear-gradient(to bottom,transparent 0,#000 22%,#000 78%,transparent 100%);mask-image:linear-gradient(to bottom,transparent 0,#000 22%,#000 78%,transparent 100%)}
            }
            .howdi-intro-bar{position:absolute;left:0;right:0;top:0;display:flex;justify-content:space-between;padding:max(16px,env(safe-area-inset-top)) 16px 0;gap:12px}
            .howdi-intro-btn{min-width:44px;min-height:44px;padding:0 18px;border-radius:999px;border:1.5px solid rgba(255,255,255,.55);background:rgba(4,21,43,.55);color:#fff;font:600 15px Inter,system-ui,sans-serif;cursor:pointer;backdrop-filter:blur(6px)}
            .howdi-intro-btn:focus-visible{outline:3px solid #7fb0ff;outline-offset:2px}
            .howdi-intro-word{position:absolute;left:0;right:0;bottom:max(28px,env(safe-area-inset-bottom));text-align:center;color:#dbe8ff;font:500 15px Inter,system-ui,sans-serif;letter-spacing:.02em}
            @media (prefers-reduced-motion:reduce){.howdi-intro.glow,.howdi-intro.glow .howdi-intro-glow{animation:none}}
          `}</style>
          {reduce ? (
            <img className="howdi-intro-still" src={introPoster} alt="HOWDI" />
          ) : (
            <video
              ref={videoRef}
              className="howdi-intro-video"
              poster={introPoster}
              autoPlay
              muted={muted}
              playsInline
              preload="auto"
              aria-hidden="true"
              onPlaying={() => setPlaying(true)}
              onEnded={() => finish("natural")}
              onError={finish}
            >
              <source src={introWebm} type="video/webm" />
              <source src={introMp4} type="video/mp4" />
            </video>
          )}
          <div className="howdi-intro-glow" aria-hidden="true" />
          <div className="howdi-intro-bar">
            {reduce ? <span /> : (
              <button
                type="button"
                className="howdi-intro-btn"
                aria-pressed={!muted}
                onClick={() => {
                  const next = !muted;
                  setMuted(next);
                  if (videoRef.current) videoRef.current.muted = next;
                }}
              >
                {muted ? "Sound on" : "Sound off"}
              </button>
            )}
            <button ref={skipRef} type="button" className="howdi-intro-btn" onClick={finish}>Skip</button>
          </div>
          <div className="howdi-intro-word">One identity. Many possibilities.</div>
        </div>
      )}
    </>
  );
}
