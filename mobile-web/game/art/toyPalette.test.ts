import { describe, expect, it } from "vitest";
import { ACCENT_COLORS, BASE_COLORS, BODY_COLORS, DETAIL_COLORS, SKY_COLORS, TOY_COLORS, type ToyColor } from "./toyPalette";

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
const hue = (hex: number) => {
  const [r, g, b] = channels(hex);
  const max = Math.max(r, g, b);
  const range = max - Math.min(r, g, b);
  if (range === 0) return 0;
  const sector = max === r ? ((g - b) / range + 6) % 6 : max === g ? (b - r) / range + 2 : (r - g) / range + 4;
  return sector * 60;
};

describe("장난감 색표", () => {
  it("바탕 색은 밝되 눈부신 흰색은 아니고 채도가 낮음", () => {
    for (const [key, hex] of Object.entries(BASE_COLORS)) {
      expect(lightness(hex), key).toBeGreaterThanOrEqual(0.72);
      expect(lightness(hex), key).toBeLessThanOrEqual(0.92);
      expect(chroma(hex), key).toBeLessThanOrEqual(0.08);
    }
  });

  it("바닥, 테두리, 벽 순서로 밝아지고 서로 구분될 만큼 차이 남", () => {
    const { plaza, wallShade, white, pathStone } = BASE_COLORS;
    expect(lightness(wallShade) - lightness(plaza)).toBeGreaterThanOrEqual(0.03);
    expect(lightness(white) - lightness(wallShade)).toBeGreaterThanOrEqual(0.04);
    expect(lightness(pathStone) - lightness(plaza)).toBeGreaterThanOrEqual(0.04);
  });

  it("하늘은 위가 지평선보다 진하고, 구름은 하늘보다 밝음", () => {
    expect(lightness(SKY_COLORS.skyTop)).toBeLessThan(lightness(SKY_COLORS.skyHorizon));
    expect(hue(SKY_COLORS.skyTop)).toBeGreaterThanOrEqual(190);
    expect(hue(SKY_COLORS.skyTop)).toBeLessThanOrEqual(220);
    expect(lightness(SKY_COLORS.cloud)).toBeGreaterThan(lightness(SKY_COLORS.skyHorizon));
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

  it("피부색은 따뜻한 밝은 톤", () => {
    expect(hue(BODY_COLORS.skin)).toBeGreaterThanOrEqual(15);
    expect(hue(BODY_COLORS.skin)).toBeLessThanOrEqual(45);
    expect(lightness(BODY_COLORS.skin)).toBeGreaterThanOrEqual(0.7);
    expect(lightness(BODY_COLORS.skin)).toBeLessThanOrEqual(0.88);
  });

  it("머리카락·눈·입·신발은 피부보다 어둡고, 볼은 피부보다 진한 분홍", () => {
    const darker = ["hairBlack", "hairBrown", "hairChestnut", "hairGrey", "eye", "mouth", "shoe"] as const;
    for (const key of darker) expect(lightness(BODY_COLORS[key]), key).toBeLessThan(lightness(BODY_COLORS.skin));
    for (const key of ["eye", "shoe"] as const) expect(lightness(BODY_COLORS[key]), key).toBeLessThanOrEqual(0.3);
    expect(chroma(BODY_COLORS.cheek) - chroma(BODY_COLORS.skin)).toBeGreaterThanOrEqual(0.1);
    expect(hue(BODY_COLORS.cheek)).toBeLessThanOrEqual(15);
  });

  it("한 키는 한 묶음에만 있고 TOY_COLORS에서 같은 값", () => {
    const groups = [BASE_COLORS, SKY_COLORS, ACCENT_COLORS, DETAIL_COLORS, BODY_COLORS];
    const keys = groups.flatMap((group) => Object.keys(group));
    expect(new Set(keys).size).toBe(keys.length);
    expect(Object.keys(TOY_COLORS).sort()).toEqual([...keys].sort());
    for (const group of groups) {
      for (const [key, hex] of Object.entries(group)) expect(TOY_COLORS[key as ToyColor]).toBe(hex);
    }
  });

  it("값을 바꿀 수 없음", () => {
    for (const table of [TOY_COLORS, BASE_COLORS, SKY_COLORS, ACCENT_COLORS, DETAIL_COLORS, BODY_COLORS]) {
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
