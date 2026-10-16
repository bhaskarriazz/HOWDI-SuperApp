// Story music: "Share a Story with music" (no active own Story), "Add another Story 🎵" (after the final own Story),
// the composer Music entry and the "Find more songs" sheet. HOWDI V8 Stories language; the flow references were used
// for behaviour only. Data is the local preview list in ./storyMusic.js — labels only, no audio is played or implied.
import { useEffect, useMemo, useState } from "react";
import HowdiIcon from "./HowdiIcon.jsx";
import { BUILTIN_TRACKS, fetchTracks, loadSaved, setSaved, MOODS, GENRES } from "./storyMusic.js";
import "./HowdiStoryMusic.css";

const PREVIEW_NOTE = "Preview list: HOWDI mood tracks. Audio playback and the full song catalogue are not connected yet.";

function Art({ track, size = 44 }) {
  return <span className="hsm-art hsm-art-mood" style={{ width: size, height: size, "--t": track.tint }} aria-hidden="true">♫</span>;
}

function TrackRow({ t, selected, saved, onSave, onUse, compact }) {
  return (
    <li className={`hsm-row ${compact ? "compact" : ""} ${selected ? "is-selected" : ""}`} data-track={t.id}>
      <Art track={t} size={compact ? 40 : 46} />
      <span className="hsm-meta"><b>{t.title}</b><small>{[t.mood, t.genre].filter(Boolean).join(" · ")}</small></span>
      {onSave ? <button type="button" className={`hsm-fav ${saved ? "on" : ""}`} onClick={() => onSave(t)} aria-pressed={saved} aria-label={saved ? `Remove ${t.title} from saved` : `Save ${t.title}`}>{saved ? "★" : "☆"}</button> : null}
      <button type="button" className="hsm-use" onClick={() => onUse(t)} aria-label={selected ? `${t.title} selected` : `Use ${t.title}`} aria-pressed={selected}>{selected ? "✓" : <HowdiIcon name="chev" size={16} />}</button>
    </li>
  );
}

// variant "empty": the member has no active Story · variant "end": after the final own Story in the viewer.
export function HowdiStoryMusicPrompt({ variant = "empty", onUse, onFindMore, onCreatePlain, onNext }) {
  const end = variant === "end";
  return (
    <section className={`hsm-prompt ${end ? "is-end" : ""}`} data-story-music={variant} aria-label={end ? "Add another Story" : "Share a Story with music"}>
      <header>
        <span className="hsm-badge" aria-hidden="true">🎵</span>
        <div><h3>{end ? "Add another Story 🎵" : "Share a Story with music"}</h3><p>{end ? "You're all caught up on your Stories. Add another with a song." : "You have no active Story. Pick a song and share your day."}</p></div>
      </header>
      <p className="hsm-label">Suggested</p>
      <ul className="hsm-list">{BUILTIN_TRACKS.slice(0, 3).map((t) => <TrackRow key={t.id} t={t} compact onUse={onUse} />)}</ul>
      <div className="hsm-actions">
        <button type="button" className="hsm-more" onClick={onFindMore}><HowdiIcon name="search" size={16} />Find more songs</button>
        <button type="button" className="hsm-plain" onClick={onCreatePlain}>Create without music</button>
        {end && onNext ? <button type="button" className="hsm-plain" onClick={onNext}>Next stories <HowdiIcon name="chev" size={14} /></button> : null}
      </div>
    </section>
  );
}

// Composer Music step: suggested tracks inline, the chosen track, and "Find more songs". Stores the label in music_track.
export function HowdiStoryMusicField({ value, onChange, onFindMore }) {
  return (
    <div className="hsm-field" data-story-music-field>
      <div className="hsm-field-head"><b>Music</b>{value ? <span className="hsm-chosen" data-story-music-chosen>♫ {value}<button type="button" onClick={() => onChange("")} aria-label={`Remove ${value}`}>×</button></span> : <small>Optional</small>}</div>
      <div className="hsm-field-chips" role="group" aria-label="Suggested music">
        {BUILTIN_TRACKS.map((t) => <button type="button" key={t.id} className={value === t.title ? "on" : ""} aria-pressed={value === t.title} onClick={() => onChange(value === t.title ? "" : t.title)}><i style={{ "--t": t.tint }} aria-hidden="true">♫</i>{t.title}</button>)}
        <button type="button" className="hsm-field-more" onClick={onFindMore}><HowdiIcon name="search" size={14} />Find more songs</button>
      </div>
    </div>
  );
}

const TABS = [["suggested", "Suggested"], ["mood", "Mood"], ["genre", "Genre"], ["saved", "Saved"]];
export function HowdiStoryMusicPicker({ open, selected, onClose, onUse }) {
  const [tab, setTab] = useState("suggested");
  const [q, setQ] = useState("");
  const [mood, setMood] = useState("");
  const [genre, setGenre] = useState("");
  const [tracks, setTracks] = useState(BUILTIN_TRACKS);
  const [saved, setSavedIds] = useState([]);
  useEffect(() => { if (open) setSavedIds(loadSaved()); }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    fetchTracks({ q, mood: tab === "mood" ? mood : "", genre: tab === "genre" ? genre : "" }).then((list) => { if (live) setTracks(list); });
    return () => { live = false; };
  }, [open, q, tab, mood, genre]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  const shown = useMemo(() => (tab === "saved" ? tracks.filter((t) => saved.includes(t.id)) : tracks), [tab, tracks, saved]);
  const toggleSave = (t) => { const on = !saved.includes(t.id); setSaved(t.id, on); setSavedIds(loadSaved()); };
  if (!open) return null;
  const chips = tab === "mood" ? MOODS : tab === "genre" ? GENRES : null;
  const chosen = tab === "mood" ? mood : genre; const choose = tab === "mood" ? setMood : setGenre;
  return (
    <div className="hsm-overlay" role="dialog" aria-modal="true" aria-label="Find more songs" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} data-story-music-picker>
      <div className="hsm-sheet">
        <header className="hsm-sheet-head"><h3>Find more songs</h3><button type="button" className="hsm-close" onClick={onClose} aria-label="Close">×</button></header>
        <label className="hsm-search"><HowdiIcon name="search" size={18} /><span className="hsm-sr">Search songs</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search songs or moods" /></label>
        <div className="hsm-tabs" role="tablist" aria-label="Browse music">{TABS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>)}</div>
        {chips ? <div className="hsm-chips" role="group" aria-label={tab === "mood" ? "Moods" : "Genres"}><button type="button" className={!chosen ? "on" : ""} onClick={() => choose("")}>All</button>{chips.map((c) => <button key={c} type="button" className={chosen === c ? "on" : ""} onClick={() => choose(c)}>{c}</button>)}</div> : null}
        <p className="hsm-note" role="note" data-story-music-source="local-preview">{PREVIEW_NOTE}{tab === "saved" ? " Saved songs are kept on this device." : ""}</p>
        {shown.length ? <ul className="hsm-list">{shown.map((t) => <TrackRow key={t.id} t={t} selected={selected === t.title} saved={saved.includes(t.id)} onSave={toggleSave} onUse={(x) => { onUse(x); onClose(); }} />)}</ul>
          : <p className="hsm-state">{tab === "saved" ? "No saved songs yet. Tap ☆ to save one." : "No songs match. The full catalogue is not connected yet."}</p>}
      </div>
    </div>
  );
}
