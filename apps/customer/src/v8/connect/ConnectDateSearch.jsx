import { useEffect, useRef, useState } from "react";
import { ZBtn, ZCard, ZField, ZInput, ZList, ZNote, ZRow } from "../zen/ZenKit.jsx";
import { dateSearchPath, readDateSearchPage } from "./connectDateSearch.mjs";

const initial = { type: "posts", date: "last7", from: "", to: "", creator: "", query: "" };
const blank = { rows: [], cursor: null, basis: null, searched: false };
const current = (check) => {
  try { return typeof check === "function" && Boolean(check()); } catch { return false; }
};

export default function ConnectDateSearch({ sessionKey, isCurrentSession, api, onOpen, onSignIn }) {
  if (typeof sessionKey !== "string" || !sessionKey || !current(isCurrentSession)
      || typeof api !== "function" || typeof onOpen !== "function") {
    return <ZNote>Date search is unavailable here.</ZNote>;
  }
  return <DateSearch key={sessionKey} {...{ isCurrentSession, api, onOpen, onSignIn }} />;
}

function DateSearch({ isCurrentSession, api, onOpen, onSignIn }) {
  const [filters, setFilters] = useState(initial);
  const [zone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  const [page, setPage] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const request = useRef(null);
  const activePath = useRef(null);
  const fence = useRef(isCurrentSession);
  fence.current = isCurrentSession;

  useEffect(() => () => request.current?.abort(), []);

  function change(field, value) {
    request.current?.abort();
    request.current = null;
    activePath.current = null;
    setFilters((previous) => ({ ...previous, [field]: value }));
    setPage(blank);
    setBusy(false);
    setError(null);
  }

  async function run(path, cursor = null) {
    if (request.current || !current(fence.current)) return;
    const controller = new AbortController();
    request.current = controller;
    activePath.current = path;
    setBusy(true);
    setError(null);
    // Show only the latest page. The API rechecks each page's current visibility;
    // keeping older page rows could expose items whose permissions changed.
    setPage(blank);
    const live = () => request.current === controller && !controller.signal.aborted && current(fence.current);
    try {
      const data = await readDateSearchPage(api, path, cursor, controller.signal);
      if (live()) setPage({ rows: data.rows, cursor: data.nextCursor, basis: data.basis, searched: true });
    } catch (reason) {
      if (live()) {
        const code = reason?.status === 401 ? "SIGN_IN_REQUIRED" : reason?.code;
        const message = {
          SIGN_IN_REQUIRED: "Sign in again to continue.",
          INVALID_DATE_CURSOR: "This search page expired. Start the search again.",
          INVALID_DATE_FILTER: "Check the date range, time zone and creator.",
          INVALID_QUERY: "Enter 2 to 80 search characters.",
          DATE_SEARCH_UNSUPPORTED: "Date search is unavailable for this content type.",
        }[code] || "Date search is temporarily unavailable.";
        setError({ code, message, restart: code === "INVALID_DATE_CURSOR",
          retry: !code || code === "DATE_SEARCH_UNAVAILABLE" });
      }
    } finally {
      if (live()) setBusy(false);
      if (request.current === controller) request.current = null;
    }
  }

  function search(event) {
    event.preventDefault();
    if (request.current) return;
    try { void run(dateSearchPath({ ...filters, timeZone: zone })); }
    catch (reason) { setPage(blank); setError({ message: reason.message }); }
  }

  return <section aria-label="Connect date search">
    <ZCard>
      <form onSubmit={search}>
        <ZField label="Content type"><select className="zk-input" value={filters.type} onChange={(e) => change("type", e.target.value)}>
          <option value="posts">Posts</option><option value="articles">Articles</option><option value="vibes">Vibes</option>
        </select></ZField>
        <ZField label="Date range"><select className="zk-input" value={filters.date} onChange={(e) => change("date", e.target.value)}>
          <option value="yesterday">Yesterday</option><option value="last7">Last 7 Days</option>
          <option value="last30">Last 30 Days</option><option value="custom">Custom dates</option><option value="">Any date (creator required)</option>
        </select></ZField>
        {filters.date === "custom" && <>
          <ZField label="Start date"><ZInput type="date" required value={filters.from} onChange={(e) => change("from", e.target.value)} /></ZField>
          <ZField label="End date"><ZInput type="date" required value={filters.to} onChange={(e) => change("to", e.target.value)} /></ZField>
        </>}
        <ZField label="Exact creator handle"><ZInput value={filters.creator} maxLength={31} autoCapitalize="none"
          onChange={(e) => change("creator", e.target.value)} placeholder="@handle" /></ZField>
        <ZField label="Keywords (optional)"><ZInput type="search" value={filters.query} maxLength={80} onChange={(e) => change("query", e.target.value)} /></ZField>
        <p>Time zone: {zone}</p>
        <ZBtn type="submit" disabled={busy}>Search</ZBtn>
      </form>
    </ZCard>
    {busy && <p role="status">Searching…</p>}
    {error && <ZCard>
      <ZNote kind="err">{error.message}</ZNote>
      {error.code === "SIGN_IN_REQUIRED" && onSignIn && <ZBtn onClick={onSignIn}>Sign in</ZBtn>}
      {(error.restart || error.retry) && activePath.current && <ZBtn onClick={() => run(activePath.current)}>
        {error.restart ? "Start search again" : "Retry search"}</ZBtn>}
    </ZCard>}
    {page.searched && <p>{page.basis === "published_at" ? "Dates show when Vibes were published." : "Dates show when posts or articles were created."}</p>}
    {page.searched && !page.rows.length && <p>{page.cursor ? "No visible results on this page." : "No matching results on this page."}</p>}
    {page.rows.length > 0 && <ZList>{page.rows.map(({ dateAt, ...row }) => <ZRow key={row.route}
      title={row.title} sub={[row.creator && `@${row.creator}`, new Date(dateAt).toLocaleString(undefined, { timeZone: zone })].filter(Boolean).join(" · ")}
      onClick={() => { if (current(fence.current)) onOpen(row); }} chev />)}</ZList>}
    {page.cursor && <ZBtn onClick={() => run(activePath.current, page.cursor)} disabled={busy}>Next results</ZBtn>}
  </section>;
}
