"use client";

import { useEffect, useRef, useState } from "react";
import type { BodySpot } from "@/game/massScript";
import type { ViewerAngle, ViewerMotion, ViewerRole, ViewerScene } from "./characterViewerScene";

const ROLES: Array<[ViewerRole, string]> = [
  ["PLAYER", "내 캐릭터"],
  ["PRIEST", "사제"],
  ["READER", "독서자"],
];
const MOTIONS: Array<[ViewerMotion, string]> = [
  ["IDLE", "가만히"],
  ["WALK", "걷기"],
  ["RUN", "뛰기"],
  ["SIGN_OF_CROSS", "성호"],
  ["BREAST_STRIKE", "가슴 치기"],
  ["SMALL_CROSSES", "작은 십자"],
];
const ANGLES: Array<[ViewerAngle, string]> = [
  ["WHOLE", "전체"],
  ["RIGHT_SHOULDER", "오른쪽 어깨"],
  ["LEFT_SHOULDER", "왼쪽 어깨"],
  ["BACK", "뒤"],
];
const SPOT_NAMES: Record<string, string> = {
  REST: "쉼",
  FOREHEAD: "이마",
  LIPS: "입술",
  CHEST: "가슴",
  CHEST_OUT: "가슴 앞",
  LEFT_SHOULDER: "왼쪽 어깨",
  RIGHT_SHOULDER: "오른쪽 어깨",
  UP: "위",
  DOWN: "아래",
  LEFT: "왼쪽",
  RIGHT: "오른쪽",
};

function spotName(spot: BodySpot): string {
  if (SPOT_NAMES[spot]) return SPOT_NAMES[spot];
  const [part, end] = spot.split("_");
  return `${SPOT_NAMES[part]} ${SPOT_NAMES[end]}`;
}

function Choice<T extends string>({ items, value, onPick }: { items: Array<[T, string]>; value: T | null; onPick: (next: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map(([key, label]) => (
        <button
          key={key}
          type="button"
          onClick={() => onPick(key)}
          className={`rounded-full px-3 py-1.5 text-sm font-semibold ${value === key ? "bg-[#3a2c28] text-white" : "bg-white text-[#3a2c28] shadow-sm"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

// 개발용: 캐릭터 하나를 크게 띄워 돌려 보며 어깨와 동작을 확인
export function CharacterViewer() {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ViewerScene | null>(null);
  const [role, setRole] = useState<ViewerRole>("PLAYER");
  const [sit, setSit] = useState(false);
  const [motion, setMotion] = useState<ViewerMotion>("IDLE");
  const [paused, setPaused] = useState(false);
  const [stage, setStage] = useState("");

  useEffect(() => {
    let disposed = false;
    let timer = 0;
    import("./characterViewerScene").then(({ createViewerScene }) => {
      if (disposed || !hostRef.current) return;
      sceneRef.current = createViewerScene(hostRef.current);
      timer = window.setInterval(() => {
        const now = sceneRef.current?.stageOf();
        setStage(now ? (now.from === now.to ? spotName(now.from) : `${spotName(now.from)} -> ${spotName(now.to)}`) : "");
      }, 100);
    });
    return () => {
      disposed = true;
      window.clearInterval(timer);
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, []);

  const gesture = motion !== "IDLE" && motion !== "WALK" && motion !== "RUN";

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-[#dde8ef]">
      <div ref={hostRef} className="absolute inset-0" />
      <div className="absolute inset-x-0 top-0 flex flex-col gap-2 p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <Choice items={ROLES} value={role} onPick={(next) => (setRole(next), sceneRef.current?.setRole(next))} />
        <Choice
          items={[["STAND", "서기"], ["SIT", "앉기"]] as Array<["STAND" | "SIT", string]>}
          value={sit ? "SIT" : "STAND"}
          onPick={(next) => (setSit(next === "SIT"), sceneRef.current?.setSit(next === "SIT"))}
        />
        <Choice
          items={MOTIONS}
          value={motion}
          onPick={(next) => (setMotion(next), setPaused(false), sceneRef.current?.setMotion(next), sceneRef.current?.setPaused(false))}
        />
      </div>
      <div className="absolute inset-x-0 bottom-0 flex flex-col gap-2 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {gesture && (
          <div className="flex flex-wrap items-center gap-1.5">
            <Choice
              items={[["PREV", "이전 단계"], ["TOGGLE", paused ? "재생" : "멈춤"], ["NEXT", "다음 단계"]] as Array<["PREV" | "TOGGLE" | "NEXT", string]>}
              value={null}
              onPick={(next) => {
                if (next === "TOGGLE") {
                  setPaused(!paused);
                  sceneRef.current?.setPaused(!paused);
                  return;
                }
                sceneRef.current?.stepStage(next === "NEXT" ? 1 : -1);
                setPaused(true);
              }}
            />
            <span className="rounded-full bg-white/80 px-3 py-1.5 text-sm text-[#3a2c28]">{stage}</span>
          </div>
        )}
        <Choice items={ANGLES} value={null} onPick={(next) => sceneRef.current?.setAngle(next)} />
        <p className="text-xs text-[#3a2c28]/70">한 손가락으로 끌면 돌아가고, 두 손가락으로 벌리거나 휠을 굴리면 커지고 작아져요</p>
      </div>
    </main>
  );
}
