"use client";

import { useState } from "react";
import type { Hud } from "@/game/session";

// 사라지는 동안에도 글자가 남아 있어야 서서히 흐려지므로 마지막 글자를 기억함
function useLastText(text: string | null): string {
  const [last, setLast] = useState(text ?? "");
  if (text !== null && text !== last) setLast(text);
  return text ?? last;
}

const bubble =
  "pointer-events-auto rounded-2xl bg-[#3a2c28]/75 px-4 py-2 text-center break-keep text-white shadow-md backdrop-blur-sm transition-opacity duration-300";

export function GameHud({ hud, onSit }: { hud: Hud; onSit: () => void }) {
  const notice = useLastText(hud.notice);
  const hint = useLastText(hud.hint);
  const mass = hud.mass;

  return (
    <div
      className="pointer-events-none absolute inset-0 flex flex-col items-center"
      style={{
        paddingTop: "env(safe-area-inset-top)",
        paddingBottom: "env(safe-area-inset-bottom)",
        paddingLeft: "max(1rem, env(safe-area-inset-left))",
        paddingRight: "max(1rem, env(safe-area-inset-right))",
      }}
    >
      {mass ? (
        <div
          className="pointer-events-auto mt-3 w-full max-w-[22rem] rounded-2xl bg-white/85 px-4 py-2 text-[#3a2c28] shadow-md"
          style={{ touchAction: "manipulation" }}
        >
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-[15px] font-semibold break-keep">
              <span className="text-[13px] font-medium opacity-70">{mass.part}</span> · {mass.scene}
            </p>
            <p className="shrink-0 text-[13px] font-medium tabular-nums opacity-70">
              {mass.index} / {mass.total}
            </p>
          </div>
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-[#3a2c28]/15">
            <div
              className="h-full rounded-full bg-[#c98f72] transition-[width] duration-500"
              style={{ width: `${(mass.index / mass.total) * 100}%` }}
            />
          </div>
        </div>
      ) : (
        <p
          className="pointer-events-auto mt-3 max-w-full rounded-full bg-white/85 px-4 py-2 text-center break-keep text-[15px] font-semibold text-[#3a2c28] shadow-md"
          style={{ touchAction: "manipulation" }}
        >
          {hud.place} · {hud.task}
        </p>
      )}

      <p
        role="status"
        aria-hidden={hud.notice === null}
        className={`${bubble} mt-3 max-w-[22rem] text-base font-medium ${hud.notice ? "opacity-100" : "pointer-events-none opacity-0"}`}
        style={{ touchAction: "manipulation" }}
      >
        {notice}
      </p>

      <div className="mt-auto mb-10 flex flex-col items-center gap-3 landscape:mb-3">
        {mass?.subtitle && (
          <p
            className="pointer-events-auto max-w-[22rem] rounded-2xl bg-[#3a2c28]/80 px-4 py-2.5 text-center text-[15px] leading-snug break-keep text-white shadow-md"
            style={{ touchAction: "manipulation" }}
          >
            {mass.subtitle}
          </p>
        )}
        {hud.exitHint && (
          // 글자 위를 탭해도 그쪽(출입구 쪽)으로 걸어가도록 탭을 막지 않음
          <p className="pointer-events-none rounded-full bg-white/85 px-4 py-2 text-sm font-semibold text-[#3a2c28] shadow-md">
            ↓ 출입구는 화면 아래쪽이에요
          </p>
        )}
        {hud.sitButton && (
          <button
            type="button"
            aria-disabled={hud.sitPending}
            onClick={hud.sitPending ? undefined : onSit}
            className={`pointer-events-auto min-h-14 min-w-36 rounded-full bg-[#3a2c28] px-8 text-lg font-bold text-white shadow-lg ${hud.sitPending ? "opacity-70" : "active:scale-95"}`}
            style={{ touchAction: "manipulation" }}
          >
            {hud.sitPending ? "자리로 가는 중" : "앉기"}
          </button>
        )}
        <p
          aria-hidden={hud.hint === null}
          className={`${bubble} max-w-[22rem] text-sm ${hud.hint ? "opacity-100" : "pointer-events-none opacity-0"}`}
          style={{ touchAction: "manipulation" }}
        >
          {hint}
        </p>
      </div>

      <div
        className={`pointer-events-none absolute inset-0 bg-black transition-opacity duration-200 ${hud.curtain ? "opacity-100" : "opacity-0"}`}
      />
    </div>
  );
}
