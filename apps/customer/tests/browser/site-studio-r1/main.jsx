import { createRoot } from "react-dom/client";
import { useState } from "react";
import "../../../src/v8/zen/zen-kit.css";
import { WEB008 } from "../../../src/v8/zen/site-studio/SiteStudio.jsx";
function App() {
  const [user, setUser] = useState({ id: 101 });
  return (<div>
    <div style={{ display: "flex", gap: 8, padding: 8, position: "fixed", top: 0, left: 0, right: 0, zIndex: 10000, background: "#fff" }}>
      <button id="to-a" onClick={() => setUser({ id: 101 })}>Account A</button>
      <button id="to-b" onClick={() => setUser({ id: 202 })}>Account B</button>
      <button id="out" onClick={() => setUser(null)}>Sign out</button>
    </div>
    <div className="zk" data-testid="studio"><WEB008 back={() => {}} go={() => {}} params={{ template: "ST-FREE-001" }} ctx={{ user, requireLogin: () => {} }} /></div>
  </div>);
}
createRoot(document.getElementById("root")).render(<App />);
