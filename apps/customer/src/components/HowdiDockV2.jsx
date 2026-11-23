import { useEffect, useMemo, useRef, useState } from 'react';
import './HowdiDockV2.css';
import HowdiIcon from './HowdiIcon.jsx';
import {
  DESTINATIONS,
  DEFAULT_DOCK_ITEMS,
  DOCK_STORAGE_KEY,
  MINOR_SUPPRESSED_KEYS,
  filterDockItemsForMinor,
  isUserMinor,
  moveDockItem,
  readDockItems,
  renameDockItem,
  replaceDockItem,
} from './howdiDockItems.js';

// Approved outline icon for each canonical destination (replaces the text glyphs in DESTINATIONS[].icon).
const DOCK_ICON = { connect: 'connect', shop: 'shop', spark: 'spark', move: 'move', work: 'works', learn: 'learn', messages: 'comment', hpay: 'wallet', vibe: 'play', profile: 'user' };

function readDock() {
  return readDockItems(localStorage.getItem(DOCK_STORAGE_KEY));
}

function readUserIsMinor() {
  try {
    if (typeof window !== 'undefined' && window.__howdiIsMinor) return true;
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('howdiUser') : null;
    const u = raw ? JSON.parse(raw) : null;
    return isUserMinor(u);
  } catch {
    return false;
  }
}

// Navigation handshake with the customer App (no DOM text matching).
// The dock asks; App.jsx answers through its own existing navigation (openNavigationOSArea etc.)
// and marks the request handled. If nothing answers, the destination isn't available on this build.
export function requestHowdiDestination(destination) {
  const detail = { destination, handled: false };
  window.dispatchEvent(new CustomEvent('howdi:navigate', { detail }));
  return detail.handled === true;
}

// Which dock key should look active for the App's current canonical destination.
// A destination that isn't pinned falls back to the pillar that owns it (Messages/Vibe live in Connect).
export function dockActiveKey(active, keys) {
  if (!active) return '';
  if (keys.includes(active)) return active;
  if ((active === 'messages' || active === 'vibe') && keys.includes('connect')) return 'connect';
  return '';
}

export default function HowdiDockV2({ fixedPillars = false }) {
  const [items, setItems] = useState(readDock);
  const [isMinor, setIsMinor] = useState(readUserIsMinor);
  const [editing, setEditing] = useState(false);
  const [sparkOpen, setSparkOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [active, setActive] = useState(() => (typeof window !== 'undefined' && window.__howdiActiveDestination) || '');
  const [activeRide, setActiveRide] = useState(null);
  const holdTimer = useRef(null);
  const heldRef = useRef(false);

  useEffect(() => {
    let alive = true;
    const checkActiveRide = () => {
      try {
        const token = localStorage.getItem('howdiSessionToken');
        if (!token) { setActiveRide(null); return; }
        const apiBase = (typeof window !== 'undefined' && (window.location?.hostname?.includes('howdi.in') ? window.location.origin : 'http://localhost:5000'));
        fetch(`${apiBase}/api/v8/rides`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' })
          .then((r) => r.json())
          .then((d) => {
            if (!alive) return;
            const rides = Array.isArray(d?.rides) ? d.rides : [];
            const cur = rides.find((r) => ['requested', 'accepted', 'in_trip'].includes(r.state));
            setActiveRide(cur || null);
          })
          .catch(() => { if (alive) setActiveRide(null); });
      } catch {
        if (alive) setActiveRide(null);
      }
    };
    checkActiveRide();
    const interval = setInterval(checkActiveRide, 12000);
    return () => { alive = false; clearInterval(interval); };
  }, []);

  useEffect(() => {
    const onActive = (event) => setActive(String(event.detail?.destination || ''));
    window.addEventListener('howdi:active', onActive);
    // Header "Ask HOWDI" (NAV-001) opens the same Spark sheet as the fixed-centre dock action.
    const onSparkOpen = () => { setEditing(false); setSparkOpen(true); };
    window.addEventListener('howdi:spark-open', onSparkOpen);
    const checkMinor = () => setIsMinor(readUserIsMinor());
    window.addEventListener('storage', checkMinor);
    window.addEventListener('howdi:user', checkMinor);
    window.addEventListener('howdi:auth-change', checkMinor);
    // The App mounts first and may have announced its destination before this listener existed.
    if (window.__howdiActiveDestination) setActive(String(window.__howdiActiveDestination));
    // One permanent bottom navigation on mobile: while the dock is mounted it replaces the legacy mobile bar.
    document.documentElement.classList.add('howdi-dock-v2-on');
    return () => {
      window.removeEventListener('howdi:active', onActive);
      window.removeEventListener('howdi:spark-open', onSparkOpen);
      window.removeEventListener('storage', checkMinor);
      window.removeEventListener('howdi:user', checkMinor);
      window.removeEventListener('howdi:auth-change', checkMinor);
      document.documentElement.classList.remove('howdi-dock-v2-on');
    };
  }, []);

  useEffect(() => {
    if (!fixedPillars) localStorage.setItem(DOCK_STORAGE_KEY, JSON.stringify(items));
  }, [fixedPillars, items]);

  useEffect(() => () => {
    if (holdTimer.current) window.clearTimeout(holdTimer.current);
  }, []);

  const visibleItems = useMemo(() => filterDockItemsForMinor(fixedPillars ? DEFAULT_DOCK_ITEMS : items, isMinor), [fixedPillars, items, isMinor]);
  const usedKeys = useMemo(() => new Set(visibleItems.map((item) => item.key)), [visibleItems]);

  const beginHold = () => {
    if (holdTimer.current) window.clearTimeout(holdTimer.current);
    heldRef.current = false;
    holdTimer.current = window.setTimeout(() => {
      heldRef.current = true; // the release that follows a hold must not navigate
      setEditing(true);
      holdTimer.current = null;
    }, 2000);
  };

  const cancelHold = () => {
    if (holdTimer.current) {
      window.clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
  };

  const flash = (text) => { setNotice(text); window.setTimeout(() => setNotice(''), 3200); };

  const navigate = (key) => {
    if (editing || heldRef.current) { heldRef.current = false; return; }
    if (isMinor && MINOR_SUPPRESSED_KEYS.has(key)) {
      flash('This pillar is not available for accounts under 18.');
      return;
    }
    if (key === 'spark') {
      // The fixed centre button opens Aurora. The header Ask HOWDI control can
      // continue to use the lightweight action sheet through howdi:spark-open.
      if (!requestHowdiDestination('search')) flash('Spark isn’t available on this HOWDI build yet.');
      return;
    }
    if (!requestHowdiDestination(key)) flash(`${DESTINATIONS[key].label} isn’t available on HOWDI yet.`);
  };

  const sparkGo = (key) => {
    setSparkOpen(false);
    if (!requestHowdiDestination(key)) flash('That part of HOWDI isn’t available yet.');
  };

  const activeKey = dockActiveKey(active, visibleItems.map((item) => item.key));

  const renameItem = (index, label) => setItems((current) => renameDockItem(current, index, label));
  const moveItem = (index, direction) => setItems((current) => moveDockItem(current, index, direction));
  const replaceItem = (index, key) => setItems((current) => replaceDockItem(current, index, key));
  const resetDock = () => setItems(DEFAULT_DOCK_ITEMS);

  const dockNav = (
    <>
      {activeRide && active !== 'move' && (
        <div
          className="howdi-active-ride-pill"
          role="status"
          aria-label="Active Ride return"
          onClick={() => requestHowdiDestination('move')}
        >
          <div className="harp-car">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 16l1.5-5h11L19 16M4 16h16v3H4zM7 19v1.5M17 19v1.5" />
            </svg>
          </div>
          <div className="harp-text">
            <b>Active Ride · {activeRide.state === 'in_trip' ? 'On Trip' : activeRide.state === 'accepted' ? 'Driver assigned' : 'Finding driver'}</b>
            <small>{activeRide.destination ? `To ${activeRide.destination}` : 'Tap to return to trip'}</small>
          </div>
          <span className="harp-arrow">Return →</span>
        </div>
      )}
      <nav
        className="howdi-dock-v2"
        aria-label="HOWDI quick access"
        onPointerDown={fixedPillars ? undefined : beginHold}
        onPointerUp={cancelHold}
        onPointerCancel={cancelHold}
        onPointerLeave={cancelHold}
        onContextMenu={(event) => {
          if (fixedPillars) return;
          event.preventDefault();
          setEditing(true);
        }}
      >
        {visibleItems.map((item, index) => {
          const meta = DESTINATIONS[item.key];
          const isSpark = item.key === 'spark';
          return (
            <button
              key={`${item.key}-${index}`}
              type="button"
              className={`howdi-dock-v2-item ${isSpark ? 'is-spark' : ''} ${activeKey === item.key ? 'is-active' : ''}`}
              onClick={() => navigate(item.key)}
              aria-current={activeKey === item.key ? 'page' : undefined}
              aria-label={isSpark ? 'Open Spark' : `Open ${item.label || meta.label}`}
              data-destination={item.key}
            >
              <span className="howdi-dock-v2-icon" aria-hidden="true"><HowdiIcon name={DOCK_ICON[item.key]} size={isSpark ? 24 : 18} /></span>
              <span className="howdi-dock-v2-label">{isSpark ? meta.label : (item.label || meta.label)}</span>
            </button>
          );
        })}
      </nav>

      {!fixedPillars && <button
        type="button"
        className="howdi-dock-v2-edit"
        onClick={() => setEditing(true)}
        aria-label="Customize quick access"
        title="Customize dock"
      >
        ⋯
      </button>}
    </>
  );

  return (
    <div className="howdi-dock-v2-root" data-howdi-dock-v2>
      {notice && <div className="howdi-dock-v2-notice" role="status">{notice}</div>}

      {dockNav}

      {editing && (
        <div className="howdi-dock-v2-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setEditing(false);
        }}>
          <section className="howdi-dock-v2-editor" role="dialog" aria-modal="true" aria-labelledby="howdi-dock-title">
            <div className="howdi-dock-v2-editor-head">
              <div>
                <p className="howdi-dock-v2-kicker">YOUR QUICK ACCESS</p>
                <h2 id="howdi-dock-title">Customize dock</h2>
                <p>Spark stays fixed in the centre. Labels can change without changing what a shortcut opens.</p>
              </div>
              <button type="button" className="howdi-dock-v2-close" onClick={() => setEditing(false)} aria-label="Close">×</button>
            </div>

            <div className="howdi-dock-v2-editor-list">
              {visibleItems.map((item, index) => {
                const isSpark = item.key === 'spark';
                return (
                  <div className={`howdi-dock-v2-editor-row ${isSpark ? 'is-locked' : ''}`} key={`edit-${item.key}-${index}`}>
                    <div className="howdi-dock-v2-editor-main">
                      <span className="howdi-dock-v2-editor-icon" aria-hidden="true"><HowdiIcon name={DOCK_ICON[item.key]} size={18} /></span>
                      <div>
                        <strong>{DESTINATIONS[item.key].label}</strong>
                        <small>{isSpark ? 'Fixed global action' : 'Shortcut identity stays unchanged'}</small>
                      </div>
                    </div>

                    {isSpark ? (
                      <span className="howdi-dock-v2-lock">Fixed</span>
                    ) : (
                      <div className="howdi-dock-v2-editor-controls">
                        <input
                          value={item.label}
                          onChange={(event) => renameItem(index, event.target.value)}
                          aria-label={`Rename ${DESTINATIONS[item.key].label}`}
                          maxLength={14}
                        />
                        <select
                          value={item.key}
                          onChange={(event) => replaceItem(index, event.target.value)}
                          aria-label={`Replace ${DESTINATIONS[item.key].label}`}
                        >
                          {Object.entries(DESTINATIONS)
                            .filter(([key]) => key !== 'spark' && (!isMinor || !MINOR_SUPPRESSED_KEYS.has(key)) && (key === item.key || !usedKeys.has(key)))
                            .map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
                        </select>
                        <div className="howdi-dock-v2-order">
                          <button type="button" onClick={() => moveItem(index, -1)} disabled={index === 0 || index - 1 === 2} aria-label="Move left">←</button>
                          <button type="button" onClick={() => moveItem(index, 1)} disabled={index === items.length - 1 || index + 1 === 2} aria-label="Move right">→</button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="howdi-dock-v2-editor-foot">
              <button type="button" className="howdi-dock-v2-reset" onClick={resetDock}>Reset default</button>
              <button type="button" className="howdi-dock-v2-done" onClick={() => setEditing(false)}>Done</button>
            </div>
          </section>
        </div>
      )}

      {sparkOpen && (
        <div className="howdi-dock-v2-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setSparkOpen(false);
        }}>
          <section className="howdi-spark-v2" role="dialog" aria-modal="true" aria-labelledby="howdi-spark-title">
            <div className="howdi-dock-v2-editor-head">
              <div>
                <p className="howdi-dock-v2-kicker">SPARK</p>
                <h2 id="howdi-spark-title">Ask, discover, prepare</h2>
                <p>Spark can prepare a HOWDI action. The owning HOWDI feature still asks you to confirm it.</p>
              </div>
              <button type="button" className="howdi-dock-v2-close" onClick={() => setSparkOpen(false)} aria-label="Close">×</button>
            </div>
            <div className="howdi-spark-v2-actions">
              <button type="button" onClick={() => sparkGo('search')}>Ask HOWDI</button>
              <button type="button" onClick={() => sparkGo('shop')}>Find a product</button>
              <button type="button" onClick={() => sparkGo('work')}>Find a service</button>
              <button type="button" onClick={() => sparkGo('learn')}>Find a class</button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
