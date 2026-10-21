// Desktop rail destinations (approved Gallery X01/X02). Pure data + logic so it can be tested without a DOM.
export const RAIL_ITEMS = [
  { key: 'home', label: 'Home' },
  { key: 'connect', label: 'Connect', icon: 'connect' },
  { key: 'shop', label: 'Shop', icon: 'shop' },
  { key: 'spark', label: 'Spark', icon: 'spark' },
  { key: 'move', label: 'Move', icon: 'move' },
  { key: 'work', label: 'Work', icon: 'works' },
  { key: 'learn', label: 'Learn', icon: 'learn' },
];
export const RAIL_FOOT = [
  { key: 'hpay', label: 'HPay', icon: 'wallet' },
  { key: 'profile', label: 'My HOWDI', icon: 'user' },
];
// Home is the landing surface (the App reports "connect" as the active pillar there).
export function railActiveKey(active, onHome) {
  if (onHome && (!active || active === 'connect')) return 'home';
  return active === 'messages' || active === 'vibe' ? 'connect' : active || '';
}
