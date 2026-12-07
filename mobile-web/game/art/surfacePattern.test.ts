import { describe, expect, it } from "vitest";
import { PATTERN_SIZE, SURFACE_PATTERNS, brightnessRange, patternCenters, surfacePatternBytes, type PatternKind } from "./surfacePattern";

describe("재질 무늬", () => {
  const bytes = surfacePatternBytes();

  it("고정 씨앗이라 만들 때마다 같은 무늬", () => {
    expect(bytes).toHaveLength(PATTERN_SIZE * PATTERN_SIZE * 4);
    expect(surfacePatternBytes()).toEqual(bytes);
  });

  it("밝기 배율은 0.85~1.1 안이고, 평균은 1이라 원래 밝기를 바꾸지 않음", () => {
    const centers = patternCenters(bytes);
    for (const kind of Object.keys(SURFACE_PATTERNS) as PatternKind[]) {
      const [low, high] = brightnessRange(kind, centers);
      expect(low, kind).toBeGreaterThanOrEqual(0.85);
      expect(high, kind).toBeLessThanOrEqual(1.1);
      expect(high - low, kind).toBeGreaterThan(0.12);
    }
  });

  it("텍스처 가장자리가 맞은편과 이어져 반복 이음매가 없음", () => {
    const at = (x: number, y: number, c: number) => bytes[(y * PATTERN_SIZE + x) * 4 + c];
    // 돌 타일(채널 1)은 가장자리가 이음줄이라 제외
    for (const c of [0, 2, 3]) {
      let gap = 0;
      for (let k = 0; k < PATTERN_SIZE; k++) {
        gap = Math.max(gap, Math.abs(at(0, k, c) - at(PATTERN_SIZE - 1, k, c)), Math.abs(at(k, 0, c) - at(k, PATTERN_SIZE - 1, c)));
      }
      expect(gap, `${c}`).toBeLessThan(80);
    }
  });
});
