"use client";

import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { motion, useReducedMotion, useScroll, useSpring } from "motion/react";

/* A small ring that trails the pointer and opens over anything clickable. It
   never replaces the native cursor and stays off for touch and reduced motion. */
export function CursorLens() {
  const ring = useRef<HTMLDivElement>(null);
  const x = useSpring(-200, { stiffness: 420, damping: 36, mass: 0.35 });
  const y = useSpring(-200, { stiffness: 420, damping: 36, mass: 0.35 });

  useEffect(() => {
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const node = ring.current;
    if (!node) return;

    const active = () => fine.matches && !calm.matches;
    const hide = () => node.classList.remove("is-visible", "is-active");

    const move = (event: PointerEvent) => {
      if (!active() || event.pointerType !== "mouse") {
        hide();
        return;
      }
      x.set(event.clientX);
      y.set(event.clientY);
      node.classList.add("is-visible");
      const target = event.target instanceof Element ? event.target : null;
      node.classList.toggle(
        "is-active",
        Boolean(target?.closest("a, button, summary, [role='tab'], [data-cursor]")),
      );
    };

    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", hide);
    window.addEventListener("blur", hide);
    fine.addEventListener("change", hide);
    calm.addEventListener("change", hide);
    return () => {
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", hide);
      window.removeEventListener("blur", hide);
      fine.removeEventListener("change", hide);
      calm.removeEventListener("change", hide);
    };
  }, [x, y]);

  return (
    <motion.div ref={ring} className="cursor-lens" style={{ x, y }} aria-hidden="true">
      <span className="cursor-lens__ring" />
    </motion.div>
  );
}

/* Reading progress under the app bar. It reports position, so it stays on when
   motion is reduced; only the spring is dropped. */
export function ScrollProgress() {
  const calm = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const smooth = useSpring(scrollYProgress, { stiffness: 180, damping: 30, mass: 0.4 });
  return (
    <motion.div
      className="scroll-progress"
      style={{ scaleX: calm ? scrollYProgress : smooth }}
      aria-hidden="true"
    />
  );
}

/* Buttons lean a few pixels toward the pointer. The hit area does not move. */
export function Magnetic({
  children,
  strength = 0.28,
  max = 8,
}: {
  children: ReactNode;
  strength?: number;
  max?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const calm = useReducedMotion();
  const x = useSpring(0, { stiffness: 320, damping: 22, mass: 0.5 });
  const y = useSpring(0, { stiffness: 320, damping: 22, mass: 0.5 });

  const move = (event: ReactPointerEvent<HTMLSpanElement>) => {
    if (calm || event.pointerType !== "mouse" || !ref.current) return;
    const box = ref.current.getBoundingClientRect();
    const dx = (event.clientX - (box.left + box.width / 2)) * strength;
    const dy = (event.clientY - (box.top + box.height / 2)) * strength;
    x.set(Math.max(-max, Math.min(max, dx)));
    y.set(Math.max(-max, Math.min(max, dy)));
  };

  const leave = () => {
    x.set(0);
    y.set(0);
  };

  return (
    <motion.span
      ref={ref}
      className="magnetic"
      style={{ x, y }}
      onPointerMove={move}
      onPointerLeave={leave}
      onPointerCancel={leave}
    >
      {children}
    </motion.span>
  );
}

/* Shared pointer maths for cards: spotlight position and a small tilt. Values
   land on CSS custom properties so moving the pointer never re-renders React. */
export function trackPointer(event: ReactPointerEvent<HTMLElement>) {
  if (event.pointerType !== "mouse") return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const el = event.currentTarget;
  const box = el.getBoundingClientRect();
  if (!box.width || !box.height) return;
  const px = (event.clientX - box.left) / box.width;
  const py = (event.clientY - box.top) / box.height;
  el.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`);
  el.style.setProperty("--my", `${(py * 100).toFixed(1)}%`);
  el.style.setProperty("--rx", `${((0.5 - py) * 4).toFixed(2)}deg`);
  el.style.setProperty("--ry", `${((px - 0.5) * 5).toFixed(2)}deg`);
}

export function resetPointer(event: ReactPointerEvent<HTMLElement>) {
  const el = event.currentTarget;
  el.style.setProperty("--rx", "0deg");
  el.style.setProperty("--ry", "0deg");
  el.style.setProperty("--mx", "50%");
  el.style.setProperty("--my", "40%");
}
