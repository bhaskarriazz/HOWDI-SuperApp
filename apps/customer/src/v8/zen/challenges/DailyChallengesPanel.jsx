import { ZBtn, ZCard, ZNote, ZPreviewBanner } from "../ZenKit.jsx";

const COPY = {
  loading: { title: "Loading your challenges", body: "We're checking the challenge service." },
  offline: { title: "You're offline", body: "Daily goal and progress services aren't connected. Nothing has been recorded." },
  error: { title: "Challenges couldn't load", body: "No progress was saved. Try again when the service is available." },
  forbidden: { title: "You don't have access to these challenges", body: "No challenge data was changed." },
  signedOut: { title: "Sign in to view your challenges", body: "Your goals and progress are private to your account." },
  empty: { title: "No challenges yet", body: "Personal goal creation isn't connected yet. No challenge data has been saved." },
  unavailable: { title: "Personal challenges aren't connected yet", body: "HOWDI has no verified account service for personal goals, manual progress, rest days, weekly results, or noncash badges. No challenge data has been saved." },
};

/**
 * Isolated Move/Learn child view. The published APIs found in this source serve
 * creator or learning-circle challenges; neither is a personal-goal contract.
 * This component deliberately has no local fake state or write fallback.
 */
export default function DailyChallengesPanel({ pillar = "Move", status = "unavailable", onRetry }) {
  const state = COPY[status] ? status : "unavailable";
  const copy = COPY[state];
  return <section aria-labelledby="daily-challenges-title" data-challenge-state={state}>
    {state === "unavailable"
      ? <ZPreviewBanner>Personal goal saving isn't connected. Nothing is saved or sent.</ZPreviewBanner>
      : state === "loading"
        ? <ZNote kind="info">Checking your personal challenges…</ZNote>
        : null}
    <ZCard>
      <small style={{ color: "var(--z-muted)" }}>{pillar} · Personal goals</small>
      <h2 id="daily-challenges-title" style={{ margin: "6px 0", fontSize: 20, color: "var(--z-ink)" }}>Daily challenges</h2>
      <p style={{ margin: "0 0 12px", color: "var(--z-muted)" }}>{copy.title}</p>
      <p style={{ margin: 0 }}>{copy.body}</p>
      {state === "error" && onRetry && <div style={{ marginTop: 12 }}><ZBtn kind="sec" full={false} onClick={onRetry}>Try again</ZBtn></div>}
    </ZCard>
    <ZNote kind="lock">Only server-confirmed goals, self-reported progress, rest days, weekly results, and noncash badges can appear here. This view does not use HOWDI active-day counts, creator challenges, or community challenges.</ZNote>
  </section>;
}
