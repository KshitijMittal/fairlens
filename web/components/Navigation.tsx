"use client";

import { useEffect } from "react";

/* In-page anchors scroll without adding history entries, so Back still leaves
   the page. A POP navigations skip the page-enter fade and restore scroll
   instantly (the browser handles restoration; smooth scrolling is JS only). */
export default function Navigation() {
  useEffect(() => {
    let timer = 0;
    const onPop = () => {
      document.documentElement.dataset.nav = "pop";
      window.clearTimeout(timer);
      timer = window.setTimeout(() => delete document.documentElement.dataset.nav, 800);
    };
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href^="#"]') : null;
      const hash = anchor?.getAttribute("href");
      if (!hash || hash === "#") return;
      const target = document.getElementById(decodeURIComponent(hash.slice(1)));
      if (!target) return;
      event.preventDefault();
      history.replaceState(history.state, "", hash);
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      target.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
      if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
      target.focus({ preventScroll: true });
    };
    window.addEventListener("popstate", onPop);
    document.addEventListener("click", onClick);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("popstate", onPop);
      document.removeEventListener("click", onClick);
    };
  }, []);

  return null;
}
