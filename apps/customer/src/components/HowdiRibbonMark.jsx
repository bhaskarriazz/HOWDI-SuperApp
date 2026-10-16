import React from "react";
import ribbon from "../assets/howdi-ribbon.png";

// Founder-approved standalone blue/cyan HOWDI ribbon icon (supplied 2026-10-15). No letter H, no wordmark beside it.
export default function HowdiRibbonMark({ size = 44, label = "HOWDI" }) {
  return <img src={ribbon} width={size} height={size} alt={label} style={{ display: "block", borderRadius: Math.round(size * 0.22) }} />;
}
