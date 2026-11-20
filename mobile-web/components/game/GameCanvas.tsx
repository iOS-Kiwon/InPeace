"use client";

import { useEffect, useRef } from "react";
import type { Stage } from "./stage";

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
      stage = createStage(container);
    });

    return () => {
      cancelled = true;
      stage?.dispose();
    };
  }, []);

  return <div ref={containerRef} className="h-full w-full" />;
}
