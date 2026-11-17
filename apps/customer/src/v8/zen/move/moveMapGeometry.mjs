export const validPoint = p => Array.isArray(p) && p.length === 2 && p.every(n => typeof n === 'number' && Number.isFinite(n)) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 85.05112878;
// Existing meeting-point inputs accept explicit latitude,longitude as well as ordinary address text.
// No address is guessed/geocoded and no saved-address DTO is widened.
export function parseCoordinateText(text) {
  if (typeof text !== 'string' || !/^\s*-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?\s*$/.test(text)) return null;
  const [lat, lng] = text.split(',').map(Number), p = [lng, lat];
  return validPoint(p) ? p : null;
}
export function project([lng, lat], zoom) {
  const size = 256 * 2 ** zoom, sin = Math.sin(lat * Math.PI / 180);
  return [(lng + 180) / 360 * size, (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size];
}
export function unproject([x, y], zoom) {
  const size = 256 * 2 ** zoom;
  return [((x / size * 360) % 360 + 360) % 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * Math.max(0, Math.min(size, y)) / size))) * 180 / Math.PI];
}
const nearestX = (x, center, size) => x + Math.round((center - x) / size) * size;
export function screenPoint(point, center, zoom, width, height) {
  const p = project(point, zoom), c = project(center, zoom);
  return [nearestX(p[0], c[0], 256 * 2 ** zoom) - c[0] + width / 2, p[1] - c[1] + height / 2];
}
export function fitRoute(points, width, height) {
  if (!points?.length || !points.every(validPoint)) return null;
  const anchor = project(points[0], 0)[0];
  const ps = points.map(p => { const [x, y] = project(p, 0); return [nearestX(x, anchor, 256), y]; });
  const xs = ps.map(p => p[0]), ys = ps.map(p => p[1]);
  const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
  const zoom = Math.max(2, Math.min(17, Math.floor(Math.log2(Math.min(Math.max(1, width - 80) / Math.max(0.00001, right - left), Math.max(1, height - 80) / Math.max(0.00001, bottom - top))))));
  return { center: unproject([(left + right) / 2, (top + bottom) / 2], 0), zoom };
}
export function visibleTiles(center, zoom, width, height) {
  const [cx, cy] = project(center, zoom), count = 2 ** zoom;
  const x0 = Math.floor((cx - width / 2) / 256), y0 = Math.floor((cy - height / 2) / 256);
  const tiles = [];
  for (let y = y0; y <= Math.floor((cy + height / 2) / 256); y++) for (let x = x0; x <= Math.floor((cx + width / 2) / 256); x++) {
    if (y < 0 || y >= count) continue;
    const tx = ((x % count) + count) % count;
    tiles.push({ key: `${zoom}/${x}/${y}`, url: `https://tile.openstreetmap.org/${zoom}/${tx}/${y}.png`, left: x * 256 - cx + width / 2, top: y * 256 - cy + height / 2 });
  }
  return tiles;
}
export function stepLabel(step) {
  const actions = { depart: 'Start', arrive: 'Arrive', turn: 'Turn', 'new name': 'Continue', continue: 'Continue', merge: 'Merge', 'on ramp': 'Take the ramp', 'off ramp': 'Exit', fork: 'At the fork', roundabout: 'Enter the roundabout', rotary: 'Enter the roundabout', 'end of road': 'At the end of the road' };
  return `${actions[step.type] || 'Continue'}${step.modifier ? ' ' + step.modifier : ''}${step.name ? ' · ' + step.name : ''}`;
}
