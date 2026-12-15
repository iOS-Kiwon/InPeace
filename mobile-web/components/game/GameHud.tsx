"use client";

import { useState } from "react";
import { subtitlePieces } from "@/game/massScript";
import type { Hud, MassHud } from "@/game/session";

// 사라지는 동안에도 글자가 남아 있어야 서서히 흐려지므로 마지막 글자를 기억함
function useLastText(text: string | null): string {
  const [last, setLast] = useState(text ?? "");
  if (text !== null && text !== last) setLast(text);
  return text ?? last;
}

const paper = "border-2 border-[#ecd9bf] bg-[#fff8ec]/95 text-[#4a3328] shadow-[0_4px_14px_rgba(74,51,40,0.18)]";
const card = `${paper} rounded-[22px]`;
const pill = `${paper} rounded-full`;
const bubble = `pointer-events-auto ${card} px-4 py-2 text-center text-balance break-keep transition-opacity duration-300`;

function MassSubtitle({ mass, subtitle }: { mass: MassHud; subtitle: string }) {
  return (
    <div
      role="status"
      className={`pointer-events-auto relative mt-3 w-full max-w-[22rem] ${card} px-5 pt-4 pb-3.5`}
      style={{ touchAction: "manipulation" }}
    >
      <span className="absolute -top-3.5 left-4 rounded-full border-2 border-[#fff8ec] bg-[#c98f72] px-3 py-0.5 text-[13px] font-bold text-white shadow-sm">
        {mass.speaker}
      </span>
      <p key={subtitle} className="motion-safe:animate-hud-fade motion-reduce:animate-hud-appear text-center text-[15px] leading-relaxed text-balance break-keep">
        {subtitlePieces(subtitle).map((piece, index) =>
          piece.spoken ? (
            <strong key={index} className="font-bold whitespace-nowrap text-[#c2562c]">
              “{piece.text}”
            </strong>
          ) : (
            <span key={index}>{piece.text}</span>
          ),
        )}
      </p>
      {/* 자막은 시간에 맞춰 저절로 넘어가므로 탭을 받지 않는 장식 */}
      <span
        aria-hidden
        className="pointer-events-none absolute right-4 bottom-2 h-0 w-0 border-x-[6px] border-t-[7px] border-x-transparent border-t-[#c98f72] motion-safe:animate-hud-bob"
      />
    </div>
  );
}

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
        <div className={`pointer-events-auto mt-3 w-full max-w-[22rem] ${card} px-4 py-2`} style={{ touchAction: "manipulation" }}>
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-[15px] font-semibold break-keep">
              <span className="text-[13px] font-medium opacity-70">{mass.part}</span> · {mass.scene}
            </p>
            <p className="shrink-0 text-[13px] font-medium tabular-nums opacity-70">
              {mass.index} / {mass.total}
            </p>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#4a3328]/12">
            <div
              className="h-full rounded-full bg-[#c98f72] transition-[width] duration-500"
              style={{ width: `${(mass.index / mass.total) * 100}%` }}
            />
          </div>
        </div>
      ) : (
        <p
          className={`pointer-events-auto mt-3 max-w-full ${pill} px-4 py-2 text-center break-keep text-[15px] font-semibold`}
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

      <div className="mt-auto mb-10 flex w-full flex-col items-center gap-3 landscape:mb-3">
        {mass?.subtitle && <MassSubtitle mass={mass} subtitle={mass.subtitle} />}
        {hud.exitHint && (
          // 글자 위를 탭해도 그쪽(출입구 쪽)으로 걸어가도록 탭을 막지 않음
          <p className={`pointer-events-none ${pill} px-4 py-2 text-sm font-semibold`}>↓ 출입구는 화면 아래쪽이에요</p>
        )}
        {hud.sitButton && (
          <button
            type="button"
            aria-disabled={hud.sitPending}
            onClick={hud.sitPending ? undefined : onSit}
            className={`pointer-events-auto min-h-14 min-w-36 rounded-full border-2 border-[#fff8ec] bg-[#4a3328] px-8 text-lg font-bold text-white shadow-lg ${hud.sitPending ? "opacity-70" : "active:scale-95"}`}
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
