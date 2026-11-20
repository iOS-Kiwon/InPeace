"use client";

import { useEffect, useRef, useState } from "react";
import {
  advance,
  cameraViewOfSession,
  createSession,
  crowdOf,
  eyeHeightOf,
  gaitOf,
  gazeOf,
  gestureCameraOfSession,
  gestureOf,
  hudOf,
  passDoor,
  sitAmountOf,
  sitDown,
  tapGround,
  type GameSession,
  type Hud,
} from "@/game/session";
import { createTapReader } from "@/game/tapGesture";
import { WORLD } from "@/game/worldMap";
import { GameHud } from "./GameHud";
import { PALETTE, cssColor } from "./palette";
import type { Stage } from "./stage";

// 개발 서버에서 주소 뒤에 ?place=church 를 붙이면 정문을 지나 들어온 상태로 시작
function readStart(): GameSession {
  const session = createSession();
  const wantsChurch =
    process.env.NODE_ENV !== "production" &&
    new URLSearchParams(window.location.search).get("place") === "church";
  return wantsChurch ? passDoor(session, WORLD.COURTYARD.doors[0]) : session;
}

function sameHud(a: Hud, b: Hud): boolean {
  return (
    a.place === b.place &&
    a.task === b.task &&
    a.hint === b.hint &&
    a.notice === b.notice &&
    a.curtain === b.curtain &&
    a.sitButton === b.sitButton &&
    a.exitHint === b.exitHint &&
    a.mass?.scene === b.mass?.scene &&
    a.mass?.subtitle === b.mass?.subtitle
  );
}

const INITIAL_HUD = hudOf(createSession());

export function GameCanvas() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [hud, setHud] = useState<Hud>(INITIAL_HUD);
  const sitRef = useRef<() => void>(() => {});

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let stage: Stage | null = null;
    let session = readStart();
    let shownHud = INITIAL_HUD;
    // 개발 서버에서 미사 장면을 빨리 넘겨 보려고 시간 배속을 바꿀 수 있게 둠
    let timeScale = 1;

    const show = (previous: GameSession | null) => {
      if (!stage) return;
      if (previous === null || previous.snapCount !== session.snapCount) {
        stage.placeCharacter(session.place, session.position, session.facing);
      }
      const gesture = gestureOf(session);
      stage.setCharacterPose(
        session.position,
        session.facing,
        gaitOf(session),
        sitAmountOf(session),
        gesture,
      );
      stage.setCrowd(crowdOf(session), gesture);
      stage.setCameraView(cameraViewOfSession(session), {
        gaze: gazeOf(session),
        eyeHeight: eyeHeightOf(session),
        gestureCamera: gestureCameraOfSession(session),
      });
      stage.setGoalMarker(session.move?.goal ?? null);
      const nextHud = hudOf(session);
      if (!sameHud(shownHud, nextHud)) {
        shownHud = nextHud;
        setHud(nextHud);
      }
    };

    const reader = createTapReader();
    const pointAt = (event: PointerEvent) => ({
      x: event.clientX,
      y: event.clientY,
      time: event.timeStamp / 1000,
    });
    const onDown = (event: PointerEvent) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      // 손가락이 HUD 위에서 떨어져도 떼는 이벤트를 놓치지 않게 붙잡아 둠
      container.setPointerCapture(event.pointerId);
      reader.down(event.pointerId, pointAt(event));
    };
    const onMove = (event: PointerEvent) => reader.move(event.pointerId, pointAt(event));
    const onUp = (event: PointerEvent) => {
      const tap = reader.up(event.pointerId, pointAt(event));
      if (!tap || !stage) return;
      const hit = stage.pickGround(tap.at.x, tap.at.y);
      if (!hit) return;
      const previous = session;
      session = tapGround(session, hit, tap.kind === "DOUBLE");
      if (session === previous) return;
      reader.accept(tap);
      show(previous);
    };
    sitRef.current = () => {
      const previous = session;
      session = sitDown(session);
      show(previous);
    };
    const onCancel = (event: PointerEvent) => reader.cancel(event.pointerId);

    container.addEventListener("pointerdown", onDown);
    container.addEventListener("pointermove", onMove);
    container.addEventListener("pointerup", onUp);
    container.addEventListener("pointercancel", onCancel);

    // three.js를 서버 렌더링 묶음과 첫 화면 스크립트에서 빼려고 마운트 뒤에 불러옴
    import("./stage").then(({ createStage }) => {
      if (cancelled) return;
      stage = createStage(container);
      show(null);
      stage.onFrame((deltaSeconds) => {
        const previous = session;
        session = advance(session, deltaSeconds * timeScale);
        show(previous);
      });
    });

    if (process.env.NODE_ENV !== "production") {
      Object.assign(window, {
        __inpeace: {
          session: () => session,
          pick: (x: number, y: number) => stage?.pickGround(x, y) ?? null,
          speed: (scale: number) => {
            timeScale = scale;
          },
        },
      });
    }

    return () => {
      cancelled = true;
      sitRef.current = () => {};
      container.removeEventListener("pointerdown", onDown);
      container.removeEventListener("pointermove", onMove);
      container.removeEventListener("pointerup", onUp);
      container.removeEventListener("pointercancel", onCancel);
      stage?.dispose();
      if (process.env.NODE_ENV !== "production") Reflect.deleteProperty(window, "__inpeace");
    };
  }, []);

  return (
    <div className="relative h-full w-full select-none">
      <div
        ref={containerRef}
        className="absolute inset-0"
        style={{ backgroundColor: cssColor(PALETTE.sky), touchAction: "none" }}
      />
      <GameHud hud={hud} onSit={() => sitRef.current()} />
    </div>
  );
}
