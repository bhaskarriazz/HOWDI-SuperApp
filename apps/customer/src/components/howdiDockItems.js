export const DOCK_STORAGE_KEY = 'howdi:dock:v2';

export const DESTINATIONS = {
  connect: { label: 'Connect', icon: '◎', terms: ['connect', 'home'] },
  shop: { label: 'Shop', icon: '◇', terms: ['shop'] },
  spark: { label: 'Spark', icon: '✦', terms: ['spark', 'ask howdi', 'ask ai'] },
  move: { label: 'Move', icon: '➜', terms: ['move', 'rides', 'ride'] },
  work: { label: 'Work', icon: '⌁', terms: ['works', 'work'] },
  learn: { label: 'Learn', icon: '△', terms: ['learn & earn', 'learn and earn', 'learn'] },
  messages: { label: 'Messages', icon: '□', terms: ['messages', 'message'] },
  hpay: { label: 'HPay', icon: '₹', terms: ['hpay', 'wallet'] },
  vibe: { label: 'Vibe', icon: '▶', terms: ['vibe'] },
  profile: { label: 'My HOWDI', icon: '○', terms: ['my howdi', 'profile'] },
};

export const DEFAULT_DOCK_ITEMS = [
  { key: 'connect', label: 'Connect' },
  { key: 'shop', label: 'Shop' },
  { key: 'spark', label: 'Spark' },
  { key: 'move', label: 'Move' },
  { key: 'work', label: 'Work' },
  { key: 'learn', label: 'Learn' },
];

export const MINOR_SUPPRESSED_KEYS = new Set(['shop', 'move', 'work']);

export function isUserMinor(user) {
  if (!user) return false;
  if (user.is_minor === true || user.isMinor === true) return true;
  if (typeof user.age === 'number' && user.age < 18) return true;
  if (user.student_level === 'minor') return true;
  const roles = Array.isArray(user.roles) ? user.roles : [user.role].filter(Boolean);
  return roles.some((r) => String(r).toUpperCase().includes('MINOR'));
}

export function filterDockItemsForMinor(items, isMinor) {
  if (!isMinor || !Array.isArray(items)) return items;
  return items.filter((item) => !MINOR_SUPPRESSED_KEYS.has(item?.key));
}

export function readDockItems(raw) {
  try {
    const saved = typeof raw === 'string' || raw == null ? JSON.parse(raw || 'null') : raw;
    if (!Array.isArray(saved) || saved.length !== 6) return DEFAULT_DOCK_ITEMS;
    const sparkCount = saved.filter((item) => item?.key === 'spark').length;
    if (sparkCount !== 1 || saved[2]?.key !== 'spark') return DEFAULT_DOCK_ITEMS;
    const keys = Array.from(saved, (item) => item?.key);
    if (new Set(keys).size !== 6 || keys.some((key) => typeof key !== 'string' || !Object.hasOwn(DESTINATIONS, key))) return DEFAULT_DOCK_ITEMS;
    return saved.map((item) => ({
      key: item.key,
      label: item.key === 'spark'
        ? DESTINATIONS.spark.label
        : String(item.label || DESTINATIONS[item.key].label).slice(0, 14),
    }));
  } catch {
    return DEFAULT_DOCK_ITEMS;
  }
}

export function renameDockItem(items, index, label) {
  if (items[index]?.key === 'spark') return items;
  const clean = String(label || '').replace(/\s+/g, ' ').trimStart().slice(0, 14);
  return items.map((item, i) => (i === index ? { ...item, label: clean } : item));
}

export function moveDockItem(items, index, direction) {
  const target = index + direction;
  if (items[index]?.key === 'spark' || target < 0 || target >= items.length || target === 2) return items;
  const next = [...items];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export function replaceDockItem(items, index, key) {
  const usedKeys = new Set(items.map((item) => item.key));
  if (index === 2 || items[index]?.key === 'spark') return items;
  if (key === 'spark' || usedKeys.has(key) || !DESTINATIONS[key]) return items;
  const next = [...items];
  next[index] = { key, label: DESTINATIONS[key].label };
  return next;
}
