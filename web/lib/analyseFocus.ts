const FOCUS_KEY = "fairlens:analyse-focus";
let highlightTimer: number | undefined;

export function markAnalyseFocus(): void {
  try {
    sessionStorage.setItem(FOCUS_KEY, "1");
  } catch {
    // Storage can be blocked; the page still navigates, without the blink.
  }
}

export function consumeAnalyseFocus(): boolean {
  try {
    if (sessionStorage.getItem(FOCUS_KEY) !== "1") return false;
    sessionStorage.removeItem(FOCUS_KEY);
    return true;
  } catch {
    return false;
  }
}

export function scrollTopAndBlink(): void {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const blink = () => {
    const panel = document.getElementById("analyse");
    if (!panel) return;
    window.clearTimeout(highlightTimer);
    panel.classList.remove("hero__panel--highlight");
    void panel.offsetWidth;
    panel.classList.add("hero__panel--highlight");
    highlightTimer = window.setTimeout(() => {
      panel.classList.remove("hero__panel--highlight");
    }, 1000);
  };

  if (window.scrollY <= 1) {
    blink();
    return;
  }
  if (reduced) {
    window.scrollTo(0, 0);
    blink();
    return;
  }

  const started = performance.now();
  window.scrollTo({ top: 0, behavior: "smooth" });
  const settle = () => {
    if (window.scrollY <= 1) {
      blink();
      return;
    }
    if (performance.now() - started > 6000) {
      window.scrollTo(0, 0);
      blink();
      return;
    }
    requestAnimationFrame(settle);
  };
  requestAnimationFrame(settle);
}
