"use client";

import { useEffect, useRef } from "react";
import { COURTYARD_START, WORLD } from "@/game/worldMap";
import { PALETTE, cssColor } from "./palette";
import type { Stage, StageStart } from "./stage";

// 개발 서버에서 주소 뒤에 ?place=church 를 붙이면 성당 내부에서 시작
function readStart(): StageStart {
  const wantsChurch =
    process.env.NODE_ENV !== "production" &&
    new URLSearchParams(window.location.search).get("place") === "church";
  if (!wantsChurch) return { place: "COURTYARD", ...COURTYARD_START };

  const entrance = WORLD.COURTYARD.doors[0];
  return {
    place: entrance.to,
    position: entrance.arrival,
    facing: entrance.arrivalFacing,
  };
}

export function GameCanvas() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let stage: Stage | null = null;

    // three.js를 서버 렌더링 묶음과 첫 화면 스크립트에서 빼려고 마운트 뒤에 불러옴
    import("./stage").then(({ createStage }) => {
      if (cancelled) return;
      stage = createStage(container, readStart());
    });

    return () => {
      cancelled = true;
      stage?.dispose();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="h-full w-full"
      style={{ backgroundColor: cssColor(PALETTE.sky) }}
    />
  );
}
