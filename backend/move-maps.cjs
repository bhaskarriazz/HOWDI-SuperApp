'use strict';
const { mayAct } = require('./account-status.cjs');
const { environmentAllowed, databaseAllowed } = require('./phase3-preview-gate.cjs');
const BASE = '/api/v8/move/maps';
const error = (status, code, message) => Object.assign(new Error(message), { status, code });
const need = (yes, status, code, message) => { if (!yes) throw error(status, code, message); };
function coordinate(point) {
  return Array.isArray(point) && point.length === 2 && point.every(v => typeof v === 'number' && Number.isFinite(v)) && Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 85.05112878;
}
function distance(a, b) {
  const rad = n => n * Math.PI / 180;
  const h = Math.sin(rad(b[1] - a[1]) / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(rad(b[0] - a[0]) / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}
function validateEndpoints(body) {
  need(body?.share_coordinates === true, 400, 'MAP_CONSENT_REQUIRED', 'Confirm sharing these endpoints with the routing service.');
  need(coordinate(body.from) && coordinate(body.to), 400, 'COORDINATES_REQUIRED', 'Valid pickup and destination coordinates are required.');
  const meters = distance(body.from, body.to);
  need(meters >= 10 && meters <= 200000, 400, 'ROUTE_RANGE', 'Preview routing supports distinct endpoints up to 200 km apart.');
  return [body.from, body.to];
}
function normalizeRoute(data, from, to) {
  const route = data?.routes?.[0];
  need(data?.code === 'Ok' && route && coordinate(route.geometry?.coordinates?.[0]), 502, 'ROUTE_UNAVAILABLE', 'No usable route was returned.');
  const geometry = route.geometry.coordinates;
  need(route.geometry.type === 'LineString' && geometry.length >= 2 && geometry.length <= 8192 && geometry.every(coordinate), 502, 'ROUTE_UNAVAILABLE', 'Route geometry is not usable.');
  need(distance(geometry[0], from) <= 5000 && distance(geometry.at(-1), to) <= 5000, 502, 'ROUTE_UNAVAILABLE', 'The route does not match the requested endpoints.');
  need(typeof route.distance === 'number' && Number.isFinite(route.distance) && route.distance > 0 && route.distance <= 500000 && typeof route.duration === 'number' && Number.isFinite(route.duration) && route.duration >= 0 && route.duration <= 172800, 502, 'ROUTE_UNAVAILABLE', 'Route summary is not usable.');
  const raw = (route.legs || []).flatMap(l => l.steps || []);
  need(raw.length > 0 && raw.length <= 300, 502, 'ROUTE_UNAVAILABLE', 'Route directions are not usable.');
  const steps = raw.map(s => {
    need(coordinate(s.maneuver?.location) && Number.isFinite(s.distance) && s.distance >= 0 && Number.isFinite(s.duration) && s.duration >= 0, 502, 'ROUTE_UNAVAILABLE', 'A route direction is not usable.');
    const clean = v => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 120) : '';
    return { type: clean(s.maneuver.type), modifier: clean(s.maneuver.modifier), name: clean(s.name), location: s.maneuver.location, distance_m: s.distance, duration_s: s.duration };
  });
  return { geometry, distance_m: route.distance, duration_s: route.duration, steps, source: 'OSRM', planned_route: true, live_gps: false };
}
function createMoveMaps({ pool, getBody, getSessionUserFromRequest, sendJSON, env = process.env, fetchImpl = globalThis.fetch }) {
  let ready = false;
  const hits = new Map();
  const enabled = () => ready && environmentAllowed(env, 'HOWDI_MOVE_MAPS');
  async function initialize() {
    ready = false;
    if (!environmentAllowed(env, 'HOWDI_MOVE_MAPS')) return false;
    ready = databaseAllowed((await pool.query('SELECT current_database() AS name')).rows[0]?.name);
    return ready;
  }
  async function handle(req, res, url) {
    const p = url.pathname.replace(/\/+$/, '');
    if (!(p === BASE || p.startsWith(BASE + '/'))) return false;
    res.setHeader('Cache-Control', 'no-store');
    try {
      need(enabled(), 404, 'MAPS_DISABLED', 'Geographic maps are not enabled on this preview host.');
      const user = await getSessionUserFromRequest(req);
      need(mayAct(user) && Number.isSafeInteger(Number(user.id)) && Number(user.id) > 0, 401, 'SIGN_IN_REQUIRED', 'Sign in to use Move maps.');
      if (req.method === 'GET' && p === BASE + '/config') {
        sendJSON(res, 200, { status: 'success', enabled: true, routing_enabled: env.HOWDI_MOVE_OSRM === '1', tile_provider: 'OpenStreetMap', routing_provider: 'OSRM', live_gps: false, geocoding: false, center: [80.1514,17.2473] }); return true;
      }
      need(req.method === 'POST' && p === BASE + '/route', 405, 'METHOD_NOT_ALLOWED', 'Unsupported map action.');
      need(env.HOWDI_MOVE_OSRM === '1', 503, 'ROUTING_DISABLED', 'Routing is not enabled on this preview host.');
      const [from, to] = validateEndpoints(await getBody(req));
      const now = Date.now();
      for (const [uid, list] of hits) if (!list.some(t => t > now - 60000)) hits.delete(uid);
      const recent = (hits.get(user.id) || []).filter(t => t > now - 60000);
      need(recent.length < 5 && (hits.has(user.id) || hits.size < 5000), 429, 'ROUTING_RATE_LIMIT', 'Wait a minute before requesting another route.');
      recent.push(now); hits.set(user.id, recent);
      const controller = new AbortController();
      const abort = () => controller.abort(); res.once?.('close', abort);
      const timeout = setTimeout(abort, 8000);
      let reader;
      try {
        // Fixed service and numeric coordinates only. No arbitrary upstream URL or client credentials.
        const response = await fetchImpl(`https://router.project-osrm.org/route/v1/driving/${from.join(',')};${to.join(',')}?overview=full&geometries=geojson&steps=true&alternatives=false`, { signal: controller.signal, redirect: 'error', headers: { Accept: 'application/json' } });
        if (!response.ok || !response.body) throw error(502, 'ROUTE_UNAVAILABLE', 'Routing service is unavailable.');
        reader = response.body.getReader(); const decoder = new TextDecoder('utf-8', { fatal: true });
        let text = '', bytes = 0;
        while (true) { const c = await reader.read(); if (c.done) break; bytes += c.value.byteLength; need(bytes <= 1048576, 502, 'ROUTE_UNAVAILABLE', 'Routing response is too large.'); text += decoder.decode(c.value, { stream: true }); }
        text += decoder.decode();
        const route = normalizeRoute(JSON.parse(text), from, to);
        if (!res.destroyed) sendJSON(res, 200, { status: 'success', route });
      } catch (e) { throw e.status ? e : error(502, 'ROUTE_UNAVAILABLE', 'Routing service is unavailable. Try again later.'); }
      finally { clearTimeout(timeout); res.removeListener?.('close', abort); controller.abort(); if (reader) { await reader.cancel().catch(() => {}); reader.releaseLock(); } }
      return true;
    } catch (e) {
      if (!res.destroyed) sendJSON(res, e.status || 503, { status: 'error', code: e.status ? e.code : 'MAPS_UNAVAILABLE', message: e.status ? e.message : 'Map service is unavailable.' });
      return true;
    }
  }
  return { initialize, handle, enabled };
}
module.exports = { createMoveMaps, coordinate, distance, validateEndpoints, normalizeRoute };
