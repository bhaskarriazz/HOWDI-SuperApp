import { useCallback, useEffect, useState } from "react";
import { ZPage, ZI, ZPhoto, ZNote, ZBtn, money } from "../ZenKit.jsx";
import { useBag, bagCount } from "./bag.js";
import "./shop-zen.css";

// Screen wrapper: data-testid on a wrapper div (ZPage itself is position:fixed).
export function Screen({ id, children, ...pageProps }) {
  return <div data-testid={id}><ZPage {...pageProps} className={`zs ${pageProps.className || ""}`}>{children}</ZPage></div>;
}
export function BagButton({ go }) {
  const b = useBag(); const n = bagCount(b);
  return <button type="button" className="zk-ib zs-bagbtn" aria-label={`Bag, ${n} items`} onClick={() => go("SH04")}>{ZI.bag}{n > 0 && <em>{n}</em>}</button>;
}
// Generic loader: fn() -> promise. Returns {status:"loading"|"ready"|"error", data, error, reload}
export function useLoad(fn, deps) {
  const [s, setS] = useState({ status: "loading", data: null, error: "" }); const [k, setK] = useState(0);
  useEffect(() => { let live = true; setS((p) => ({ ...p, status: "loading" }));
    Promise.resolve().then(fn).then((data) => live && setS({ status: "ready", data, error: "" })).catch((e) => live && setS({ status: "error", data: null, error: e?.message || "Something went wrong" }));
    return () => { live = false; }; // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, k]);
  return { ...s, reload: useCallback(() => setK((x) => x + 1), []) };
}
export const Loading = ({ label = "Loading…" }) => <p className="zk-note" role="status" aria-busy="true"><span>{label}</span></p>;
export const ErrorBox = ({ msg, onRetry }) => <div style={{ display: "flex", flexDirection: "column", gap: 10 }}><ZNote kind="err">{msg}</ZNote>{onRetry && <ZBtn kind="sec" onClick={onRetry}>Try again</ZBtn>}</div>;
export const Empty = ({ title, sub, action, onAction }) => <div className="zk-card" style={{ textAlign: "center", display: "flex", flexDirection: "column", gap: 8, alignItems: "center" }}><b>{title}</b>{sub && <small style={{ color: "var(--z-muted)" }}>{sub}</small>}{action && <ZBtn full={false} onClick={onAction}>{action}</ZBtn>}</div>;
export const makerName = (p) => p?.creator?.display_name || (p?.creator?.public_username ? `@${p.creator.public_username}` : "");
export function Tile({ p, onClick, showMaker = true }) {
  const price = p.price?.current ?? p.price;
  return <button type="button" className="zs-tile" onClick={onClick} aria-label={`${p.name}, ${money(price)}`}>
    <ZPhoto src={p.image} label={p.image ? undefined : p.name} ratio="4/3" />
    <b className="n">{p.name}</b>{showMaker && makerName(p) && <small>{makerName(p)}</small>}<span className="p">{money(price)}</span>
  </button>;
}
export const fmtDay = (d) => { try { return new Date(d).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }); } catch { return ""; } };
