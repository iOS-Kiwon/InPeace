import { describe, expect, it } from "vitest";
import { ACCENT_COLORS, BASE_COLORS, DETAIL_COLORS, TOY_COLORS, type ToyColor } from "./toyPalette";

const channels = (hex: number) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((v) => v / 255);
const lightness = (hex: number) => {
  const rgb = channels(hex);
  return (Math.max(...rgb) + Math.min(...rgb)) / 2;
};
// HSL 채도는 흰색 가까이에서 크게 튀므로 가장 센 채널과 가장 약한 채널의 차이로 잼
const chroma = (hex: number) => {
  const rgb = channels(hex);
  return Math.max(...rgb) - Math.min(...rgb);
};

describe("장난감 색표", () => {
  it("바탕 색은 밝고 채도가 낮음", () => {
    for (const [key, hex] of Object.entries(BASE_COLORS)) {
      expect(lightness(hex), key).toBeGreaterThanOrEqual(0.85);
      expect(chroma(hex), key).toBeLessThanOrEqual(0.06);
    }
  });

  it("포인트 색은 채도가 높음", () => {
    for (const [key, hex] of Object.entries(ACCENT_COLORS)) {
      expect(chroma(hex), key).toBeGreaterThanOrEqual(0.3);
    }
  });

  it("줄기·흙·쇠 같은 색은 바탕 색보다 어두움", () => {
    for (const [key, hex] of Object.entries(DETAIL_COLORS)) {
      expect(lightness(hex), key).toBeLessThanOrEqual(0.6);
    }
  });

  it("한 키는 한 묶음에만 있고 TOY_COLORS에서 같은 값", () => {
    const groups = [BASE_COLORS, ACCENT_COLORS, DETAIL_COLORS];
    const keys = groups.flatMap((group) => Object.keys(group));
    expect(new Set(keys).size).toBe(keys.length);
    expect(Object.keys(TOY_COLORS).sort()).toEqual([...keys].sort());
    for (const group of groups) {
      for (const [key, hex] of Object.entries(group)) expect(TOY_COLORS[key as ToyColor]).toBe(hex);
    }
  });

  it("값을 바꿀 수 없음", () => {
    for (const table of [TOY_COLORS, BASE_COLORS, ACCENT_COLORS, DETAIL_COLORS]) {
      expect(Object.isFrozen(table)).toBe(true);
    }
  });

  it("0x000000~0xffffff 정수", () => {
    for (const hex of Object.values(TOY_COLORS)) {
      expect(Number.isInteger(hex)).toBe(true);
      expect(hex).toBeGreaterThanOrEqual(0);
      expect(hex).toBeLessThanOrEqual(0xffffff);
    }
  });
});
