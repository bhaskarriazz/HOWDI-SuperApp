// Spark Learn is a truthful bridge to existing Learn and SmartView capabilities.
// Structured research sources stay unavailable until their provider/rights contracts are approved.
import { ZPage } from "../ZenKit.jsx";
import { SparkSectionNav } from "./SparkNews.jsx";
import "./spark-knowledge.css";

export function SP08({ ctx, go, back }) {
  const hasLearnRoute = typeof ctx?.openArea === "function" || typeof ctx?.openZen === "function";
  const openLearn = () => {
    if (typeof ctx?.openZen === "function") return ctx.openZen("learn", "L01");
    return ctx?.openArea?.("learn");
  };

  return <div className="spark-knowledge-screen">
    <ZPage title="Learn & knowledge" kicker="SPARK · LEARN" sub="Continue learning in HOWDI or search the wider web with source context." onBack={back} className="spark-knowledge-page">
      <SparkSectionNav active="learn" go={go} />
      <header className="spark-knowledge-lead">
        <span className="spark-knowledge-mark" aria-hidden="true">知</span>
        <div><span className="spark-knowledge-overline">LEARNING DESK</span><h2>Follow a question to its source.</h2><p>Use the learning and reading tools already available in HOWDI. Spark does not invent research results.</p></div>
      </header>
      <div className="spark-knowledge-grid">
        <article className="spark-knowledge-card spark-knowledge-primary">
          <span className="spark-knowledge-tag">Existing SmartView</span>
          <h3>Search the web</h3>
          <p>Open SmartView to search when its configured provider is available. Results include source context and open through HOWDI’s existing safe viewer.</p>
          <button type="button" className="spark-knowledge-action" onClick={() => go("SV01")}>Open SmartView search <span aria-hidden="true">↗</span></button>
        </article>
        <article className="spark-knowledge-card">
          <span className="spark-knowledge-tag">HOWDI Learn</span>
          <h3>Courses and skills</h3>
          <p>Continue to the existing Learn pillar for courses, lessons and skills supported by its current contracts.</p>
          <button type="button" className="spark-knowledge-action" onClick={openLearn} disabled={!hasLearnRoute}>Open HOWDI Learn <span aria-hidden="true">↗</span></button>
          {!hasLearnRoute && <small className="spark-knowledge-muted" role="status">Learn navigation is unavailable in this host.</small>}
        </article>
        <article className="spark-knowledge-card spark-knowledge-gated" role="status">
          <span className="spark-knowledge-tag">Not connected</span>
          <h3>Academic and structured research</h3>
          <p>Wikipedia/Wikimedia, OpenAlex and World Bank connectors are not enabled here. Provider terms, attribution, caching, quotas and security need review before results can appear.</p>
          <small className="spark-knowledge-muted">No sample research results are shown.</small>
        </article>
      </div>
      <p className="spark-knowledge-note">Search availability depends on the existing SmartView provider configuration and your signed-in session. External source pages remain in SmartView.</p>
    </ZPage>
  </div>;
}

export default SP08;
