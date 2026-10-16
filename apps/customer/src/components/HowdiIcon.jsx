// HOWDI outline icon set (B1). Ported verbatim from the approved V8 icon component (V8Icon / PATHS in
// apps/customer/src/v8/V8Shell.jsx on the V8 line): 24px grid, 1.8 stroke, round caps, currentColor.
// No new icons are drawn here; only the shapes the shell already uses are carried over.
const PATHS = {
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm9 16-4.2-4.2",
  spark: "M12 3l1.8 4.9L19 9.6l-4.3 2.7L13.5 18 12 13.4 10.5 18l-1.2-5.7L5 9.6l5.2-1.7Z",
  mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Zm-6 9a6 6 0 0 0 12 0M12 18v3",
  pin: "M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10Zm0-8a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  chev: "M6 9l6 6 6-6",
  bell: "M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15ZM10 20a2 2 0 0 0 4 0",
  cart: "M3 4h2l2.4 11h10.2L20 7H6.2M9 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm8 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z",
  connect: "M16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM8 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-6 8c.4-3.3 3-5 6-5s5.6 1.7 6 5M14.5 15.2c.5-.1 1-.2 1.5-.2 2.6 0 4.6 1.5 5 4",
  shop: "M5 8h14l-1 12H6ZM9 8V6a3 3 0 0 1 6 0v2",
  move: "M4 16V10l2-5h12l2 5v6M4 10h16M4 16h16M7 16v3M17 16v3M7 13h1M16 13h1",
  works: "M4 8h16v11H4ZM9 8V5h6v3M4 13h16",
  learn: "M3 9l9-4 9 4-9 4-9-4Zm4 2v5c0 1.5 2.2 3 5 3s5-1.5 5-3v-5",
  comment: "M4 5h16v11H9l-5 4Z",
  box: "M4 7l8-4 8 4v10l-8 4-8-4ZM4 7l8 4 8-4M12 11v10",
  play: "M8 5v14l11-7Z",
  user: "M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Zm-8 9c.6-4 4-6 8-6s7.4 2 8 6",
  camera: "M4 8h3l2-3h6l2 3h3v11H4ZM12 16a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2",
  users: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9c.5-3.6 3.4-6 7-6s6.5 2.4 7 6M17 11a3 3 0 1 0-1-5.8M22 19c-.3-2.4-1.8-4.2-4-5",
  article: "M5 4h14v16H5ZM8 8h8M8 12h8M8 16h5",
  refresh: "M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6",
  heart: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z",
  star: "M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.9Z",
  check: "M5 12.5l4.2 4.2L19 7",
  alert: "M12 8v5M12 16.5v.5M10.3 4.2 2.6 18a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z",
  bulb: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3Z",
  trend: "M3 17l6-6 4 4 8-8M15 7h6v6",
  empty: "M4 13l2-8h12l2 8M4 13v6h16v-6M4 13h5l1 2h4l1-2h5",
  grid: "M4 4h7v7H4ZM13 4h7v7h-7ZM4 13h7v7H4ZM13 13h7v7h-7Z",
  x: "M6 6l12 12M18 6 6 18",
  wallet: "M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4ZM4 7l11-3v3M16 13.5h.01",
};

export default function HowdiIcon({ name, size = 20, stroke = 1.8, fill = false, className }) {
  const d = PATHS[name] || PATHS.box;
  return (
    <svg className={className ? `howdi-icon ${className}` : "howdi-icon"} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false"
      fill={fill ? "currentColor" : "none"} stroke={fill ? "none" : "currentColor"} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}
