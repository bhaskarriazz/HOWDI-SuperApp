// Zen v2 full pages (C11/C12/C19/R01/R02) sit directly under the approved global shell header (header-inner), as in the proofs.
// The Connect section sub-nav row (howdi-mobile-subnav) is not part of these proofs, so while a Zen page is open it is hidden
// (body.zen-page-open) instead of pushing the page ~48px down. The shell header itself is unchanged.
import { useEffect, useState } from "react";

let openCount = 0;
export function useZenPageTop(active = true) {
  const [top, setTop] = useState(0);
  useEffect(() => {
    if (!active) return undefined;
    openCount += 1; document.body.classList.add("zen-page-open");
    const m = () => {
      const shell = [
        document.querySelector(".fhv-header"),
        document.querySelector("header.header .header-inner"),
        document.querySelector("header.header"),
      ].find((el) => el && el.getBoundingClientRect().height > 0);
      setTop(shell ? Math.round(shell.getBoundingClientRect().bottom) : 0);
    };
    m(); const t = setTimeout(m, 300); window.addEventListener("resize", m);
    return () => { clearTimeout(t); window.removeEventListener("resize", m); openCount = Math.max(0, openCount - 1); if (!openCount) document.body.classList.remove("zen-page-open"); };
  }, [active]);
  return top;
}
