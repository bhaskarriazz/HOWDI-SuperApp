import { ZI, ZPage } from "../ZenKit.jsx";
import { SparkCompactSnowman, SparkVoiceStatus } from "./SparkCompactSnowman.jsx";
import "./spark-aurora.css";

export function SparkWorkspace({ screen, title, subtitle, onBack, tools, assistant, conversation, composer, children }) {
  return <div data-testid={screen} className={screen === "SP02" ? "zsp" : undefined}>
    <ZPage title={title} bare className={`spark-workspace ${screen === "SP02" ? "spark-workspace-chat" : "zsp-aurora"}`}>
      <header className="spark-work-heading">
        {onBack && <button className="spark-work-back" type="button" aria-label="Back" onClick={onBack}>{ZI.back}</button>}
        <span className="spark-work-mark" aria-hidden="true">{ZI.spark}</span>
        <div className="spark-work-heading-copy">
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>
        {tools}
      </header>
      <div className="spark-work-grid">
        {assistant}
        <div className="spark-work-composer">{composer}</div>
        {conversation}
      </div>
      {children}
    </ZPage>
  </div>;
}

export function SparkAssistantPane({ state, responseKey, voice, offline }) {
  return <section className="spark-assistant-pane" aria-label="Spark assistant">
    <div className="spark-assistant-stage">
      <SparkCompactSnowman state={state} responseKey={responseKey} speaking={voice.speaking} showStatus />
    </div>
    <div className="spark-assistant-caption">
      {!voice.caption && offline && <p role="status">You’re offline. You can still type.</p>}
      <SparkVoiceStatus voice={voice.phase === "listening" ? { ...voice, caption: "" } : voice} />
    </div>
  </section>;
}

export const SparkVoicePrivacy = () => <p id="spark-voice-privacy" className="spark-voice-privacy">Voice uses your browser’s speech service.</p>;
