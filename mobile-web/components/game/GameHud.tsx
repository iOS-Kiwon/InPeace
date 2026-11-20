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

  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center px-4">
      <p
        className="pointer-events-auto mt-3 max-w-full rounded-full bg-white/85 px-4 py-2 text-center break-keep text-[15px] font-semibold text-[#3a2c28] shadow-md"
        style={{ touchAction: "manipulation" }}
      >
        {hud.place} · {hud.task}
      </p>

      <p
        role="status"
        aria-hidden={hud.notice === null}
        className={`${bubble} mt-3 max-w-[22rem] text-base font-medium ${hud.notice ? "opacity-100" : "pointer-events-none opacity-0"}`}
        style={{ touchAction: "manipulation" }}
      >
        {notice}
      </p>

      <div className="mt-auto mb-10 flex flex-col items-center gap-3">
        {hud.sitButton && (
          <button
            type="button"
            onClick={onSit}
            className="pointer-events-auto min-h-14 min-w-36 rounded-full bg-[#3a2c28] px-8 text-lg font-bold text-white shadow-lg active:scale-95"
            style={{ touchAction: "manipulation" }}
          >
            앉기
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
