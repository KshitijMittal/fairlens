"use client";

import { useEffect, useRef } from "react";

type Particle = {
  side: 0 | 1;
  bx: number;
  by: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  phase: number;
  alpha: number;
};

function seeded(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const COUNT = 190;
const REACH = 190;

/* Two clouds of points stand in for the groups a fairness check compares.
   They drift slowly and lean away from the pointer as a lens, so the motion is
   continuous input rather than a loop that repeats on a timer. */
export default function BiasField() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    const host = canvas?.parentElement;
    if (!canvas || !ctx || !host) return;

    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const random = seeded(4271);
    const gauss = () => (random() + random() + random() + random() - 2) * 1.15;
    const particles: Particle[] = Array.from({ length: COUNT }, (_, i) => {
      const side = (i % 2) as 0 | 1;
      const bx = Math.min(0.98, Math.max(0.02, (side === 0 ? 0.56 : 0.82) + gauss() * 0.3));
      const by = Math.min(0.96, Math.max(0.04, (side === 0 ? 0.28 : 0.56) + gauss() * 0.28));
      return {
        side,
        bx,
        by,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        r: 1 + random() * 1.4,
        phase: random() * Math.PI * 2,
        alpha: 0.42 + random() * 0.38,
      };
    });

    let width = 0;
    let height = 0;
    let raf = 0;
    let running = false;
    let visible = true;
    let last = 0;
    let colors = ["#ffbe98", "#8fe0c0"];
    const pointer = { active: false, x: -999, y: -999 };

    const readColors = () => {
      const style = getComputedStyle(host);
      colors = [
        style.getPropertyValue("--band-accent").trim() || "#ffbe98",
        style.getPropertyValue("--band-ready").trim() || "#8fe0c0",
      ];
    };

    const resize = () => {
      const box = host.getBoundingClientRect();
      width = Math.max(1, Math.round(box.width));
      height = Math.max(1, Math.round(box.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (const p of particles) {
        p.x = p.bx * width;
        p.y = p.by * height;
      }
    };

    const draw = (now: number, step: number) => {
      ctx.clearRect(0, 0, width, height);
      const scroll = Math.min(1, Math.max(0, window.scrollY || 0) / Math.max(1, height));
      const split = scroll * 64;
      const list: { p: Particle; near: number; d: number }[] = [];

      for (const p of particles) {
        const driftX = Math.cos(now * 0.00022 + p.phase) * 8;
        const driftY = Math.sin(now * 0.00017 + p.phase * 1.3) * 7;
        const homeX = p.bx * width + driftX + (p.side === 0 ? -split : split);
        const homeY = p.by * height + driftY;

        let near = 0;
        let d = 9999;
        if (pointer.active) {
          const dx = p.x - pointer.x;
          const dy = p.y - pointer.y;
          const d2 = dx * dx + dy * dy;
          d = Math.sqrt(d2);
          if (d > 0.01 && d < REACH) {
            near = 1 - d / REACH;
            const force = near * near * 2.4 * step;
            p.vx += (dx / d) * force + (-dy / d) * force * 0.34;
            p.vy += (dy / d) * force + (dx / d) * force * 0.34;
          }
        }

        p.vx += (homeX - p.x) * 0.014 * step;
        p.vy += (homeY - p.y) * 0.014 * step;
        const damp = Math.pow(0.88, step);
        p.vx *= damp;
        p.vy *= damp;
        p.x += p.vx * step;
        p.y += p.vy * step;
        list.push({ p, near, d });
      }

      if (pointer.active) {
        ctx.lineWidth = 0.7;
        for (const { p, d } of list) {
          if (d >= REACH) continue;
          const strength = 1 - d / REACH;
          ctx.strokeStyle = colors[p.side];
          ctx.globalAlpha = strength * strength * 0.5;
          ctx.beginPath();
          ctx.moveTo(pointer.x, pointer.y);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
        }
        ctx.globalAlpha = 0.26;
        ctx.strokeStyle = colors[0];
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(pointer.x, pointer.y, 30, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 0.1;
        ctx.beginPath();
        ctx.arc(pointer.x, pointer.y, 78, 0, Math.PI * 2);
        ctx.stroke();
      }

      for (const { p, near } of list) {
        ctx.globalAlpha = Math.min(1, p.alpha + near * 0.55);
        ctx.fillStyle = colors[p.side];
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (1 + near * 0.7), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    const loop = (now: number) => {
      if (!running) return;
      const step = Math.min(2.5, Math.max(0.2, (now - last) / 16.667 || 1));
      last = now;
      draw(now, step);
      raf = requestAnimationFrame(loop);
    };

    const start = () => {
      if (calm.matches) {
        stop();
        pointer.active = false;
        draw(0, 1);
        return;
      }
      // Do not cancel the live frame when an observer re-reports visibility:
      // that left `running` true with no frame scheduled until a scroll reset it.
      if (!visible || running) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(loop);
    };

    const stop = () => {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };

    const onMove = (event: PointerEvent) => {
      if (event.pointerType === "touch" || calm.matches) return;
      const box = host.getBoundingClientRect();
      pointer.active = true;
      pointer.x = event.clientX - box.left;
      pointer.y = event.clientY - box.top;
    };

    const onLeave = () => {
      pointer.active = false;
    };

    const onMotionChange = () => {
      stop();
      start();
    };

    const onVisibility = () => {
      if (document.hidden) stop();
      else if (!calm.matches) start();
    };

    readColors();
    resize();
    const observer = new ResizeObserver(() => {
      resize();
      if (calm.matches) draw(0, 1);
    });
    observer.observe(host);

    const watcher = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible) start();
        else stop();
      },
      { rootMargin: "80px" },
    );
    watcher.observe(host);

    const mutations = new MutationObserver(() => {
      readColors();
      if (calm.matches) draw(0, 1);
    });
    mutations.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    host.addEventListener("pointermove", onMove, { passive: true });
    host.addEventListener("pointerleave", onPointerLeave);
    host.addEventListener("pointercancel", onPointerLeave);
    calm.addEventListener("change", onMotionChange);
    document.addEventListener("visibilitychange", onVisibility);
    start();

    function onPointerLeave() {
      onLeave();
    }

    return () => {
      stop();
      observer.disconnect();
      watcher.disconnect();
      mutations.disconnect();
      host.removeEventListener("pointermove", onMove);
      host.removeEventListener("pointerleave", onPointerLeave);
      host.removeEventListener("pointercancel", onPointerLeave);
      calm.removeEventListener("change", onMotionChange);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return <canvas ref={canvasRef} className="hero__field" aria-hidden="true" />;
}
