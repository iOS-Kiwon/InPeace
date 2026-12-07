import { describe, expect, it } from "vitest";
import { TOON_RAMP, toonRampBytes, toonTone } from "./toonRamp";

describe("부드러운 만화 명암", () => {
  it("빛을 더 받을수록 밝기가 줄지 않고, 단마다 정한 밝기에 머묾", () => {
    const bytes = toonRampBytes();
    expect(bytes.length).toBe(TOON_RAMP.size);
    for (let i = 1; i < bytes.length; i++) expect(bytes[i], `${i}`).toBeGreaterThanOrEqual(bytes[i - 1]);
    expect(toonTone(0)).toBeCloseTo(TOON_RAMP.tones[0], 6);
    expect(toonTone((TOON_RAMP.edges[0] + TOON_RAMP.edges[1]) / 2)).toBeCloseTo(TOON_RAMP.tones[1], 2);
    expect(toonTone(1)).toBeCloseTo(TOON_RAMP.tones[2], 6);
  });

  it("단 사이 경계가 한 칸에 툭 바뀌지 않고 여러 칸에 걸쳐 넘어감(딱딱한 셀 명암 아님)", () => {
    const bytes = toonRampBytes();
    const biggestStep = Math.max(...bytes.slice(1).map((value, i) => value - bytes[i]));
    const tallestEdge = Math.max(...TOON_RAMP.tones.slice(1).map((tone, i) => tone - TOON_RAMP.tones[i])) * 255;
    expect(biggestStep).toBeLessThan(tallestEdge / 3);
  });

  it("가장 어두운 단도 검게 꺼지지 않음", () => {
    expect(TOON_RAMP.tones[0]).toBeGreaterThanOrEqual(0.5);
  });
});
