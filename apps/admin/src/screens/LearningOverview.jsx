import React from "react";
import { EmptyState, PageHead, stateView, useLive } from "../core.jsx";

const SECTIONS = [
  ["courses", "Courses", [["total", "Total"], ["active", "Active"], ["published", "Published"], ["unpublished", "Not published"]]],
  ["enrollments", "Enrollments", [["total", "Total"], ["enrolled", "Enrolled"], ["in_progress", "In progress"], ["completed", "Completed"]]],
  ["teachers", "Teacher applications", [["total", "Total"], ["submitted", "Submitted"], ["under_review", "Under review"], ["approved", "Approved"], ["changes_required", "Changes required"], ["rejected", "Rejected"], ["suspended", "Suspended"]]],
  ["incidents", "Incidents", [["total", "Total"], ["open", "Open"], ["high_or_critical_open", "High or critical open"]]],
];

export default function LearningOverview() {
  const state = useLive("/api/admin/learn-earn/overview");
  const valid = state.kind !== "ok" || SECTIONS.every(([key, , fields]) => state.data?.overview?.[key] && fields.every(([field]) => Number.isSafeInteger(state.data.overview[key][field]) && state.data.overview[key][field] >= 0));
  const result = !valid ? { kind: "error", message: "The Learn overview response was incomplete." } : state;
  const blocked = stateView(result, { what: "Learn overview", need: "learn.read" });
  const overview = state.data?.overview;
  return <>
    <PageHead kicker="ADMIN · LEARN" title="Learn & Earn overview">
      <button className="btn" type="button" onClick={state.reload}>Refresh</button>
    </PageHead>
    <div className="card" data-testid="learn-overview-read-only" style={{ marginBottom: 14 }}><div className="pad">
      <b>Read-only aggregate view</b>
      <p className="hint" style={{ marginBottom: 0 }}>Counts only. No learner or teacher identities, course records, incident details, earnings, or payment information are returned here.</p>
    </div></div>
    {blocked || (overview ? <div className="split" data-testid="learn-overview-metrics">
      {SECTIONS.map(([key, title, fields]) => <section className="card" key={key} aria-label={title}><div className="pad">
        <div className="sectionlbl">{title.toUpperCase()}</div>
        {fields.map(([field, label]) => <div className="checkline plainw" key={field}><span>{label}</span><b>{overview[key][field]}</b></div>)}
      </div></section>)}
    </div> : <EmptyState what="Learn overview" />)}
  </>;
}
