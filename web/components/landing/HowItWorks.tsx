"use client";

import { useRef, useState } from "react";
import {
  AnimatePresence,
  motion,
  useMotionValueEvent,
  useScroll,
  useSpring,
} from "motion/react";

import { StagePreview } from "@/components/landing/Previews";

type Stage = { title: string; body: string };

/* On a wide screen with motion allowed, the five stages become a held scroll
   scene: the panel stays under the app bar while native scrolling steps
   through the stages and swaps the artefact in the window. Narrow screens,
   reduced motion and print get the plain five-column list (`.how-static`). */
export default function HowItWorks({ stages }: { stages: Stage[] }) {
  const scene = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const { scrollYProgress } = useScroll({
    target: scene,
    offset: ["start 64px", "end end"],
  });
  const smooth = useSpring(scrollYProgress, {
    stiffness: 140,
    damping: 32,
    mass: 0.45,
    restDelta: 0.001,
  });

  useMotionValueEvent(scrollYProgress, "change", (value) => {
    const next = Math.max(0, Math.min(stages.length - 1, Math.floor(value * stages.length)));
    setActive((previous) => (previous === next ? previous : next));
  });

  return (
    <>
      <div className="how-static">
        <div className="section__head">
          <div>
            <p className="label">How it works</p>
            <h2>From raw file to a decision you can defend.</h2>
          </div>
          <p className="section__intro">
            No notebooks or fairness library. Five stages, plain language, and an audit trail
            behind every number.
          </p>
        </div>
        <ol className="stages">
          {stages.map((stage, index) => (
            <li key={stage.title} className="stage">
              <p className="stage__step">Step {index + 1}</p>
              <h3>{stage.title}</h3>
              <p>{stage.body}</p>
            </li>
          ))}
        </ol>
      </div>

      <div className="how-scene" ref={scene}>
        <div className="how-sticky">
          <div className="how-sticky__head">
            <div>
              <p className="label">How it works</p>
              <h2>From raw file to a decision you can defend.</h2>
            </div>
            <p className="section__intro">
              No notebooks or fairness library. Five stages, plain language, and an audit trail
              behind every number.
            </p>
          </div>

          <div className="how-stage">
            <ol className="how-steps">
              {stages.map((stage, index) => (
                <li
                  key={stage.title}
                  className={`how-step${index === active ? " how-step--active" : ""}`}
                >
                  <span className="how-step__num">0{index + 1}</span>
                  <div className="how-step__copy">
                    <h3>{stage.title}</h3>
                    <p className="how-step__body">
                      <span>{stage.body}</span>
                    </p>
                  </div>
                </li>
              ))}
            </ol>

            <div className="how-stage__window">
              <div className="how-stage__meta">
                <span>
                  Step {active + 1} of {stages.length}
                </span>
                <span className="how-stage__rail">
                  <motion.span style={{ scaleX: smooth }} />
                </span>
              </div>
              <div className="how-stage__screen">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={active}
                    initial={{ opacity: 0, y: 18, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -12, scale: 0.985 }}
                    transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
                  >
                    <StagePreview stage={active} />
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
