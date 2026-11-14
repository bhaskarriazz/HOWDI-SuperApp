// Shared helpers for the Spark / Boost / Plus / HPay Zen screens.
import { useEffect, useState } from "react";
import { ZPage, ZPreview, ZLink, ZBtn, ZI } from "../ZenKit.jsx";
import { readHpayPreview } from "./hpayPreview.js";
import "./spark.css";

export const PREVIEW_MSG = "Preview — not connected yet";
// ZPage root wrapped so tests can find every screen by data-testid=<ID>.
export const Scr = ({ id, ...p }) => <div data-testid={id} className="zsp"><ZPage {...p} /></div>;
export const userName = (u) => String(u?.full_name || u?.name || u?.display_name || u?.username || "").trim();
export const firstName = (u) => userName(u).split(/\s+/)[0] || "";
export const inr = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;
export const inr2 = (n) => `₹${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function Loading({ label = "Loading…" }) { return <div className="zsp-state" role="status"><span className="ic">{ZI.clock}</span>{label}</div>; }
export function ErrorBox({ message, onRetry }) { return <div className="zsp-state" role="alert"><span className="ic">{ZI.alert}</span><b>Couldn't load this</b>{message}{onRetry && <ZBtn kind="sec" full={false} onClick={onRetry}>Try again</ZBtn>}</div>; }
export function Empty({ icon = "info", title, sub, children }) { return <div className="zsp-state"><span className="ic">{ZI[icon] || ZI.info}</span><b>{title}</b>{sub}{children}</div>; }
export function SignIn({ ctx, what = "this" }) { return <Empty icon="lock" title="Sign in to continue" sub={`Sign in to see ${what}.`}><ZBtn full={false} onClick={() => ctx.requireLogin?.()}>Sign in</ZBtn></Empty>; }

// Sample content is only ever shown inside an obvious dashed Preview card.
export function Sample({ children, label = "Sample layout", open: initial = false, cta = "See a sample" }) {
  const [open, setOpen] = useState(initial);
  if (!open) return <ZLink onClick={() => setOpen(true)}>{cta}</ZLink>;
  return <div className="zsp-sample"><div className="zsp-sh"><span>{label} — not your data</span><ZPreview /></div>{children}</div>;
}

// GET /api/hpay/me (read-only; used for display only — HPay is on HOLD).
export function useHpay(ctx) {
  const [s, setS] = useState({ loading: !!ctx.user, error: "", account: null, balance: null, txs: [], provider: false });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!ctx.user) {
      setS({ loading: false, error: "", account: null, balance: null, txs: [], provider: false });
      return undefined;
    }
    let live = true;
    setS({ loading: true, error: "", account: null, balance: null, txs: [], provider: false });
    readHpayPreview(ctx.api).then((d) => {
      if (!live) return;
      if (d?.status && d.status !== "success") throw new Error(d.message || "Unable to load HPay");
      const txs = (Array.isArray(d?.transactions) ? d.transactions : []).map((x, i) => {
        const dir = String(x.direction || "").toUpperCase(); const kind = String(x.transaction_type || x.kind || "").toLowerCase();
        return { id: x.id || x.txn_code || i, amount: Number(x.amount || 0), dir: dir === "CREDIT" ? "in" : dir === "DEBIT" ? "out" : "", title: x.description || x.note || x.transaction_type || "HPay activity", kind, at: x.created_at ? new Date(x.created_at) : null, ref: x.txn_code || x.reference || "" };
      });
      setS({ loading: false, error: "", account: d?.account || null, balance: d?.wallet && d.wallet.balance != null ? Number(d.wallet.balance) : null, txs, provider: d?.provider?.money_movement_connected === true });
    }).catch((e) => live && setS((x) => ({ ...x, loading: false, error: e?.message || "Unable to load HPay" })));
    return () => { live = false; };
  }, [ctx, revision]);
  return { ...s, reload: () => setRevision((n) => n + 1) };
}
export const dShort = (d) => (d ? `${d.getDate()} ${d.toLocaleDateString("en-IN", { month: "short" })}` : "");
export const monthKey = (d) => (d ? d.toLocaleDateString("en-IN", { month: "long", year: "numeric" }).toUpperCase() : "EARLIER");
