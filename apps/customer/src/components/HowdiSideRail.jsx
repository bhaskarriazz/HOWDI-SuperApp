import { useEffect, useState } from 'react';
import HowdiIcon from './HowdiIcon.jsx';
import './HowdiSideRail.css';
import { RAIL_ITEMS, RAIL_FOOT, railActiveKey } from './howdiRailItems.js';

// Desktop navigation rail (approved Gallery X01/X02, ≥1280px). It only renders the approved destinations and asks the App to open
// them through the SAME "howdi:navigate" bridge the mobile dock uses — no navigation logic of its own. Below 1280px it is hidden by CSS
// and the approved mobile/tablet dock is unchanged.
const HomeGlyph = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 11 12 4l8 7" /><path d="M6 10v9h12v-9" /><path d="M10 19v-5h4v5" />
  </svg>
);

export default function HowdiSideRail({ onNavigate, onSpark }) {
  const [active, setActive] = useState(() => (typeof window !== 'undefined' && window.__howdiActiveDestination) || '');
  const [onHome, setOnHome] = useState(false);
  useEffect(() => {
    const onActive = (e) => setActive(String(e.detail?.destination || ''));
    window.addEventListener('howdi:active', onActive);
    const probe = () => setOnHome(!!document.querySelector('.zen-host[data-zen-area="home"][data-zen-screen="G01"]'));
    probe();
    let raf = 0;
    const mo = new MutationObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(probe); });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => { window.removeEventListener('howdi:active', onActive); mo.disconnect(); cancelAnimationFrame(raf); };
  }, []);
  const key = railActiveKey(active, onHome);
  const item = (it) => (
    <button key={it.key} type="button" className={`howdi-rail-item${key === it.key ? ' is-active' : ''}`} aria-current={key === it.key ? 'page' : undefined}
      data-destination={it.key} onClick={() => (it.key === 'spark' ? onSpark() : onNavigate(it.key))}>
      <span className="howdi-rail-ic" aria-hidden="true">{it.icon ? <HowdiIcon name={it.icon} size={19} /> : <HomeGlyph />}</span>
      <span className="howdi-rail-label">{it.label}</span>
    </button>
  );
  return (
    <aside className="howdi-rail" aria-label="HOWDI navigation" data-howdi-rail>
      <button type="button" className="howdi-rail-brand" aria-label="HOWDI Home" onClick={() => onNavigate('home')}>HOWDI<i>.</i></button>
      <nav className="howdi-rail-nav" aria-label="HOWDI destinations">{RAIL_ITEMS.map(item)}</nav>
      <div className="howdi-rail-foot">{RAIL_FOOT.map(item)}</div>
    </aside>
  );
}
