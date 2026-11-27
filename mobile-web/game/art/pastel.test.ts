import { describe, expect, it } from "vitest";
import { PALETTE } from "@/components/game/palette";
import { pastelHex, pastelize, tintCell } from "./pastel";

type Rgb = [number, number, number];

function hsl([r, g, b]: Rgb): { h: number; s: number; l: number } {
  const [rr, gg, bb] = [r / 255, g / 255, b / 255];
  const max = Math.max(rr, gg, bb);
  const min = Math.min(rr, gg, bb);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h =
    max === rr ? ((gg - bb) / d + 6) % 6 : max === gg ? (bb - rr) / d + 2 : (rr - gg) / d + 4;
  return { h: h * 60, s, l };
}

const hueGap = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
const channels = (hex: number): Rgb => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];

const PRIMARIES: Rgb[] = [
  [255, 0, 0],
  [255, 255, 0],
  [0, 255, 0],
  [0, 255, 255],
  [0, 0, 255],
  [255, 0, 255],
];

const SAMPLES: Rgb[] = [
  ...PRIMARIES,
  [54, 54, 58],
  [32, 137, 107],
  [234, 145, 104],
  [96, 120, 204],
  [20, 10, 40],
  [246, 234, 212],
  [128, 128, 128],
];

describe("pastelize", () => {
  it("색상(hue)은 거의 그대로", () => {
    for (const rgb of PRIMARIES) {
      expect(hueGap(hsl(pastelize(rgb)).h, hsl(rgb).h), rgb.join()).toBeLessThanOrEqual(6);
    }
  });

  it("채도는 낮아짐", () => {
    for (const rgb of SAMPLES.filter((color) => hsl(color).s > 0.2)) {
      expect(hsl(pastelize(rgb)).s, rgb.join()).toBeLessThan(hsl(rgb).s);
    }
  });

  it("너무 어두운 색은 밝아짐", () => {
    const dark: Rgb[] = [[0, 0, 0], [54, 54, 58], [20, 10, 40], [60, 0, 0], [0, 30, 60]];
    for (const rgb of dark) {
      expect(hsl(rgb).l).toBeLessThan(0.25);
      expect(hsl(pastelize(rgb)).l, rgb.join()).toBeGreaterThan(hsl(rgb).l);
    }
  });

  it("이미 파스텔인 색은 크게 바뀌지 않음", () => {
    const before = channels(PALETTE.facade);
    const after = pastelize(before);
    after.forEach((value, k) => expect(Math.abs(value - before[k])).toBeLessThanOrEqual(12));
  });

  it("같은 입력은 늘 같은 출력", () => {
    for (const rgb of SAMPLES) expect(pastelize(rgb)).toEqual(pastelize(rgb));
  });

  it("0~255 정수만 내놓음", () => {
    for (const rgb of SAMPLES) {
      for (const value of pastelize(rgb)) {
        expect(Number.isInteger(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(255);
      }
    }
  });
});

describe("pastelHex", () => {
  it("pastelize와 같은 규칙", () => {
    const hex = 0x20896b;
    const [r, g, b] = pastelize(channels(hex));
    expect(pastelHex(hex)).toBe((r << 16) | (g << 8) | b);
  });
});

describe("tintCell", () => {
  const WIDTH = 4;
  const HEIGHT = 4;
  const cell = { x: 2, y: 0, width: 2, height: 4 };

  function sample(): Uint8ClampedArray {
    const pixels = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        const at = (y * WIDTH + x) * 4;
        const color: Rgb = x < 2 ? [200, 40, 40] : [60, 90, 220 - y * 40];
        pixels.set([...color, 255], at);
      }
    }
    return pixels;
  }
  const pixelAt = (pixels: Uint8ClampedArray, x: number, y: number): Rgb => {
    const at = (y * WIDTH + x) * 4;
    return [pixels[at], pixels[at + 1], pixels[at + 2]];
  };

  it("칸 밖은 그대로", () => {
    const pixels = sample();
    tintCell(pixels, WIDTH, cell, 0x88cc66);
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < 2; x++) expect(pixelAt(pixels, x, y)).toEqual([200, 40, 40]);
    }
  });

  it("칸의 평균 색이 바꾼 색에 가까움", () => {
    const pixels = sample();
    tintCell(pixels, WIDTH, cell, 0x88cc66);
    const sum = [0, 0, 0];
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 2; x < 4; x++) pixelAt(pixels, x, y).forEach((value, k) => (sum[k] += value));
    }
    const average = sum.map((value) => value / 8);
    channels(0x88cc66).forEach((value, k) => expect(Math.abs(average[k] - value)).toBeLessThanOrEqual(6));
  });

  it("칸 안의 밝고 어두운 순서는 유지", () => {
    const pixels = sample();
    tintCell(pixels, WIDTH, cell, 0x88cc66);
    const brightness = (rgb: Rgb) => rgb[0] + rgb[1] + rgb[2];
    for (let y = 1; y < HEIGHT; y++) {
      expect(brightness(pixelAt(pixels, 2, y))).toBeLessThan(brightness(pixelAt(pixels, 2, y - 1)));
    }
  });
});
