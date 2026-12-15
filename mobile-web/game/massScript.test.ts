import { describe, expect, it } from "vitest";
import { SCENES, subtitlePieces } from "./massScript";

describe("미사 자막", () => {
  it("큰따옴표 안 글자만 따라 하는 말 조각이고, 따옴표는 남지 않음", () => {
    expect(subtitlePieces('고백 기도를 바치며 "제 탓이요" 할 때')).toEqual([
      { text: "고백 기도를 바치며 ", spoken: false },
      { text: "제 탓이요", spoken: true },
      { text: " 할 때", spoken: false },
    ]);
    expect(subtitlePieces("따라 할 말 없음")).toEqual([{ text: "따라 할 말 없음", spoken: false }]);
  });

  it("따옴표는 짝이 맞고, 신자가 따라 하는 장면은 다 함께가 이끎", () => {
    for (const scene of SCENES) {
      expect(scene.subtitle.split('"').length % 2, scene.name).toBe(1);
      if (subtitlePieces(scene.subtitle).some((piece) => piece.spoken)) expect(scene.speaker, scene.name).toBe("다 함께");
    }
  });

  it("성호 장면은 사제가, 독서 장면은 독서자가, 강론은 사제가 이끎", () => {
    expect(SCENES.find((scene) => scene.name === "성호와 인사")?.speaker).toBe("사제");
    expect(SCENES.find((scene) => scene.name === "독서·화답송")?.speaker).toBe("독서자");
    expect(SCENES.find((scene) => scene.name === "강론")?.speaker).toBe("사제");
  });
});
