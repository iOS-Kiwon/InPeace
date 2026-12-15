import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SCENES } from "@/game/massScript";
import { createSession, hudOf, type Hud } from "@/game/session";
import { GameHud } from "./GameHud";

const render = (hud: Hud) => renderToStaticMarkup(createElement(GameHud, { hud, onSit: () => {} }));
const scene = SCENES[2];
const massHud: Hud = {
  ...hudOf(createSession()),
  hint: null,
  mass: { part: scene.part, scene: scene.name, index: 3, total: SCENES.length, speaker: scene.speaker, subtitle: scene.subtitle },
};

describe("화면 글 상자", () => {
  it("겉 틀은 탭을 통과시켜 화면을 탭해 걸을 수 있음", () => {
    expect(render(hudOf(createSession()))).toMatch(/^<div class="pointer-events-none absolute inset-0/);
  });

  it("미사 자막 창에 이끄는 사람 이름표와 따라 하는 말 강조가 있고, 상태 알림으로 읽힘", () => {
    const html = render(massHud);
    expect(html).toContain(`>${scene.speaker}</span>`);
    // 따라 하는 말이 두 줄로 갈라지면 한 번에 읽기 어려움
    expect(html).toContain(`<strong class="font-bold whitespace-nowrap text-[#c2562c]">“제 탓이요”</strong>`);
    expect(html).not.toContain('"제 탓이요"');
    expect(html.match(/role="status"/g)?.length).toBe(2);
  });

  it("넘김 표시는 장식이라 탭을 받지 않고 화면 읽기에서도 빠짐", () => {
    const arrow = render(massHud).match(/<span aria-hidden="true" class="([^"]*)"/);
    expect(arrow?.[1]).toContain("pointer-events-none");
    expect(arrow?.[1]).toContain("motion-safe:animate-hud-bob");
  });

  it("자막이 없으면 자막 창도 없음", () => {
    expect(render({ ...massHud, mass: { ...massHud.mass!, subtitle: null } })).not.toContain("animate-hud-fade");
  });
});
