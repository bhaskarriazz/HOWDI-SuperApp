import { useEffect, useRef, useState } from 'react';
import { moduleSessionKey, moduleSessionReady } from '../sessionRequest.mjs';
import { parseCoordinateText, project, unproject, screenPoint, fitRoute, visibleTiles, validPoint, stepLabel } from './moveMapGeometry.mjs';
import './move-maps.css';
const BASE = '/api/v8/move/maps';

export default function MoveMapUpgrade(props) {
  return <Capability key={moduleSessionKey(props.ctx)} {...props} />;
}
function Capability({ ctx, legacy, ...props }) {
  const [config, setConfig] = useState(null);
  useEffect(() => {
    let live = true;
    if (!ctx?.user || !moduleSessionReady(ctx)) return undefined;
    ctx.api(BASE + '/config').then(d => { if (live && moduleSessionReady(ctx) && d?.enabled === true && validPoint(d.center)) setConfig(d); }, () => {});
    return () => { live = false; };
  }, [ctx]);
  return config ? <MapPanel key={`${props.from || ''}:${props.to || ''}`} {...props} ctx={ctx} config={config} /> : legacy;
}
function MapPanel({ ctx, config, from, to, label, className, children }) {
  const a = parseCoordinateText(from), b = parseCoordinateText(to);
  const [loaded, setLoaded] = useState(false), [route, setRoute] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [index, setIndex] = useState(0);
  const [view, setView] = useState({ center: a || config.center, zoom: 13 });
  const [size, setSize] = useState({ width: 350, height: 220 });
  const [tileRevision, setTileRevision] = useState(0);
  const box = useRef(null), alive = useRef(true), lock = useRef(false), drag = useRef(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    const element = box.current;
    const resize = () => setSize({ width: Math.min(1600, element.clientWidth), height: element.clientHeight });
    resize(); const observer = new ResizeObserver(resize); observer.observe(element); return () => observer.disconnect();
  }, []);
  const load = async () => {
    if (lock.current || !moduleSessionReady(ctx)) return;
    setLoaded(true); setTileRevision(n => n + 1); setError('');
    if (!a || !b) { setError('For directions, enter pickup and destination as latitude,longitude. Address text is not geocoded. No live GPS position is shown.'); return; }
    if (!config.routing_enabled) { setError('Routing is unavailable on this host. The map does not show a verified road route.'); return; }
    lock.current = true; setBusy(true);
    try {
      const d = await ctx.api(BASE + '/route', { method: 'POST', body: { from: a, to: b, share_coordinates: true } });
      if (!alive.current || !moduleSessionReady(ctx)) return;
      if (!d?.route?.planned_route || !Array.isArray(d.route.geometry) || d.route.geometry.length < 2 || d.route.geometry.length > 8192 || !d.route.geometry.every(validPoint) || !Array.isArray(d.route.steps) || !d.route.steps.length || d.route.steps.length > 300 || d.route.steps.some(s => !validPoint(s.location))) throw Error('No usable route was returned.');
      setRoute(d.route); setIndex(0); setView(fitRoute(d.route.geometry, size.width, size.height));
    } catch (e) { if (alive.current && moduleSessionReady(ctx)) { setRoute(null); setError(e.message || 'Could not load directions.'); } }
    finally { lock.current = false; if (alive.current) setBusy(false); }
  };
  const pan = (dx, dy) => setView(v => { const p = project(v.center, v.zoom); return { ...v, center: unproject([p[0] + dx, p[1] + dy], v.zoom) }; });
  const tileError = () => setError('Some map tiles could not load. Retry the map when online.');
  const next = step => { const i = Math.max(0, Math.min(route.steps.length - 1, step)); setIndex(i); setView(v => ({ ...v, center: route.steps[i].location })); };
  return <>
    <div ref={box} className={`zk-map move-geographic${className ? ' ' + className : ''}`} data-testid="Move-geographic-map">
      {loaded ? <>
        <div className="move-tile-layer" role="img" aria-label={route ? label || 'Planned road route' : 'OpenStreetMap geographic preview; no verified road route'}>
          {visibleTiles(view.center, view.zoom, size.width, size.height).map(t => <img key={`${t.key}:${tileRevision}`} src={t.url} alt="" draggable="false" style={{ left: t.left, top: t.top }} onError={tileError} />)}
          {route && <svg viewBox={`0 0 ${size.width} ${size.height}`} aria-hidden="true"><polyline points={route.geometry.map(p => screenPoint(p, view.center, view.zoom, size.width, size.height).join(',')).join(' ')} /></svg>}
        </div>
        <div className="move-map-pan" role="group" aria-label="Pan map with arrow keys or drag" tabIndex={0}
          onKeyDown={e => { const delta = { ArrowLeft: [-80, 0], ArrowRight: [80, 0], ArrowUp: [0, -80], ArrowDown: [0, 80] }[e.key]; if (delta) { e.preventDefault(); pan(...delta); } }}
          onPointerDown={e => { drag.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={e => { if (!drag.current) return; const d = drag.current; pan(d.x - e.clientX, d.y - e.clientY); drag.current = { x: e.clientX, y: e.clientY }; }}
          onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} />
        <div className="move-map-zoom"><button type="button" aria-label="Zoom map in" disabled={view.zoom >= 17} onClick={() => setView(v => ({ ...v, zoom: Math.min(17, v.zoom + 1) }))}>+</button><button type="button" aria-label="Zoom map out" disabled={view.zoom <= 2} onClick={() => setView(v => ({ ...v, zoom: Math.max(2, v.zoom - 1) }))}>−</button></div>
        <a className="move-map-attribution" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>
      </> : <div className={`move-map-consent${children ? ' with-controls' : ''}`}><p>Load geographic tiles from OpenStreetMap. Directions share the entered endpoints with OSRM.</p><button type="button" className="zk-btn sec" onClick={load}>{a && b ? 'Load map & directions' : 'Load map'}</button></div>}
      {children}
    </div>
    {busy && <p role="status">Loading planned road directions…</p>}
    {error && <p role="status" className="move-map-status">{error} {loaded && <button type="button" className="zk-link" disabled={busy} onClick={load}>Retry map</button>}</p>}
    {route && <div className="zk-card move-directions" data-testid="Move-directions">
      <b>Planned directions · {(route.distance_m / 1000).toFixed(1)} km · {Math.ceil(route.duration_s / 60)} min</b>
      <p>No live GPS or dispatch. Review road conditions.</p>
      <p aria-live="polite">{index + 1} / {route.steps.length}: {stepLabel(route.steps[index])} · {Math.round(route.steps[index].distance_m)} m</p>
      <div><button type="button" className="zk-link" disabled={index === 0} onClick={() => next(index - 1)}>Previous direction</button><button type="button" className="zk-link" disabled={index === route.steps.length - 1} onClick={() => next(index + 1)}>Next direction</button></div>
    </div>}
  </>;
}
