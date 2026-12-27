"use client";

import { useEffect, useRef } from "react";
import { drawBakery } from "./artBakery";
import { drawOffice } from "./artOffice";

const sceneIndex = { market: 0, score: 1, research: 2 } as const;

type GameArtProps = {
  scene: "bakery" | keyof typeof sceneIndex;
  happy: boolean;
  step: number;
};

export function GameArt({ scene, happy, step }: GameArtProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef(0);

  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let timer: number | undefined;
    const draw = () => {
      const tick = reducedMotion.matches ? 0 : frame.current;
      if (scene === "bakery") drawBakery(context, happy, step, tick);
      else drawOffice(context, happy, sceneIndex[scene], tick);
    };
    const updateAnimation = () => {
      window.clearInterval(timer);
      draw();
      if (!reducedMotion.matches && !document.hidden) {
        timer = window.setInterval(() => {
          frame.current += 1;
          draw();
        }, 125);
      }
    };

    updateAnimation();
    reducedMotion.addEventListener("change", updateAnimation);
    document.addEventListener("visibilitychange", updateAnimation);
    return () => {
      window.clearInterval(timer);
      reducedMotion.removeEventListener("change", updateAnimation);
      document.removeEventListener("visibilitychange", updateAnimation);
    };
  }, [scene, happy, step]);

  return (
    <canvas
      ref={canvas}
      width={232}
      height={130}
      aria-hidden="true"
      style={{ display: "block", width: "100%", imageRendering: "pixelated" }}
    />
  );
}
