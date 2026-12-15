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
  followRangeOf,
  hudOf,
  sitAmountOf,
  sitDown,
  tapGround,
  type GameSession,
  type Hud,
} from "@/game/session";
import { createTapReader } from "@/game/tapGesture";
import { GameHud } from "./GameHud";
import { TOY_COLORS, cssColor } from "./palette";
import type { Stage } from "./stage";

type LoadState =
  | { kind: "LOADING"; done: number; total: number }
  | { kind: "READY" }
  | { kind: "LOAD_FAILED" }
  | { kind: "NO_3D" };

const LOADING_START: LoadState = { kind: "LOADING", done: 0, total: 0 };

function sameHud(a: Hud, b: Hud): boolean {
  return (
    a.place === b.place &&
    a.task === b.task &&
    a.hint === b.hint &&
    a.notice === b.notice &&
    a.curtain === b.curtain &&
    a.sitButton === b.sitButton &&
    a.sitPending === b.sitPending &&
    a.exitHint === b.exitHint &&
    a.mass?.scene === b.mass?.scene &&
    a.mass?.speaker === b.mass?.speaker &&
    a.mass?.subtitle === b.mass?.subtitle
  );
}

const INITIAL_HUD = hudOf(createSession());

const NO_3D_MESSAGE = "이 기기에서는 3D 화면을 열 수 없어요. 다른 브라우저로 열어 주세요.";
const LOAD_FAILED_MESSAGE = "성당 그림을 받아 오지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.";

const panel =
  "absolute inset-x-6 top-1/3 flex flex-col items-center gap-3 rounded-2xl bg-white/90 px-5 py-4 text-center text-base font-semibold break-keep text-[#3a2c28] shadow-md";

// iOS Safari는 viewport 설정과 touch-action만으로는 핀치·더블탭 확대를 다 막지 못함
function blockPageZoom(): () => void {
  const prevent = (event: Event) => event.preventDefault();
  const preventPinch = (event: TouchEvent) => {
    if (event.touches.length > 1) event.preventDefault();
  };
  const options = { passive: false } as const;
  const events: Array<[string, EventListener]> = [
    ["gesturestart", prevent],
    ["gesturechange", prevent],
    ["dblclick", prevent],
    ["contextmenu", prevent],
    ["touchmove", preventPinch as EventListener],
  ];
  for (const [type, listener] of events) document.addEventListener(type, listener, options);
  return () => {
    for (const [type, listener] of events) document.removeEventListener(type, listener);
  };
}

export function GameCanvas() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [hud, setHud] = useState<Hud>(INITIAL_HUD);
  const [load, setLoad] = useState<LoadState>(LOADING_START);
  const [attempt, setAttempt] = useState(0);
  const sitRef = useRef<() => void>(() => {});

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let stage: Stage | null = null;
    let session = createSession();
    const unblockZoom = blockPageZoom();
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
      const crowdChanged =
        previous === null ||
        previous.mass !== session.mass ||
        previous.place !== session.place ||
        previous.flow !== session.flow;
      if (crowdChanged) stage.setCrowd(crowdOf(session), gesture);
      stage.setCameraView(cameraViewOfSession(session), {
        gaze: gazeOf(session),
        eyeHeight: eyeHeightOf(session),
        gestureCamera: gestureCameraOfSession(session),
        followRange: followRangeOf(session),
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
    const libraryReady = import("./modelLibrary").then(({ loadModelLibrary }) =>
      loadModelLibrary((done, total) => {
        if (!cancelled) setLoad({ kind: "LOADING", done, total });
      }),
    );
    Promise.all([import("./stage"), libraryReady]).then(
      ([{ createStage }, library]) => {
        if (cancelled) {
          library.dispose();
          return;
        }
        try {
          stage = createStage(container, library);
        } catch {
          library.dispose();
          setLoad({ kind: "NO_3D" });
          return;
        }
        setLoad({ kind: "READY" });
        show(null);
        stage.onFrame((deltaSeconds) => {
          const previous = session;
          session = advance(session, deltaSeconds * timeScale);
          show(previous);
        });
      },
      () => {
        libraryReady.then(
          (library) => library.dispose(),
          () => {},
        );
        if (!cancelled) setLoad({ kind: "LOAD_FAILED" });
      },
    );

    if (process.env.NODE_ENV !== "production") {
      Object.assign(window, {
        __inpeace: {
          session: () => session,
          pick: (x: number, y: number) => stage?.pickGround(x, y) ?? null,
          speed: (scale: number) => {
            timeScale = scale;
          },
          stats: () => stage?.stats() ?? null,
          tune: (options: { quality?: number | null; measure?: boolean }) => stage?.tune(options),
          hands: () => stage?.handReaches() ?? [],
        },
      });
    }

    return () => {
      cancelled = true;
      unblockZoom();
      sitRef.current = () => {};
      container.removeEventListener("pointerdown", onDown);
      container.removeEventListener("pointermove", onMove);
      container.removeEventListener("pointerup", onUp);
      container.removeEventListener("pointercancel", onCancel);
      stage?.dispose();
      if (process.env.NODE_ENV !== "production") Reflect.deleteProperty(window, "__inpeace");
    };
  }, [attempt]);

  const retry = () => {
    setLoad(LOADING_START);
    setAttempt((count) => count + 1);
  };
  const percent =
    load.kind === "LOADING" && load.total > 0 ? Math.round((load.done / load.total) * 100) : 0;

  return (
    <div className="relative h-full w-full select-none">
      <div
        ref={containerRef}
        className="absolute inset-0"
        style={{ backgroundColor: cssColor(TOY_COLORS.sky), touchAction: "none" }}
      />
      {load.kind === "READY" && <GameHud hud={hud} onSit={() => sitRef.current()} />}
      {load.kind === "LOADING" && (
        <div role="status" className={panel}>
          <p>성당 그림을 받아 오는 중이에요</p>
          <div
            className="h-2 w-full overflow-hidden rounded-full bg-[#3a2c28]/15"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
          >
            <div
              className="h-full rounded-full bg-[#c98f72] transition-[width] duration-300"
              style={{ width: `${percent}%` }}
            />
          </div>
          <p className="text-sm font-medium tabular-nums opacity-70">{percent}%</p>
        </div>
      )}
      {load.kind === "LOAD_FAILED" && (
        <div role="alert" className={panel}>
          <p>{LOAD_FAILED_MESSAGE}</p>
          <button
            type="button"
            onClick={retry}
            className="min-h-12 min-w-32 rounded-full bg-[#3a2c28] px-6 text-base font-bold text-white shadow-lg active:scale-95"
            style={{ touchAction: "manipulation" }}
          >
            다시 시도
          </button>
        </div>
      )}
      {load.kind === "NO_3D" && (
        <p role="alert" className={panel}>
          {NO_3D_MESSAGE}
        </p>
      )}
    </div>
  );
}
