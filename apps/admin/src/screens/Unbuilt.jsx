import React from "react";
import { PageHead, NotBuilt } from "../core.jsx";
export default function Unbuilt({ what }) {
  return (<><PageHead kicker={"ADMIN · " + String(what).toUpperCase()} title={what} /><NotBuilt what={what} /></>);
}
