import type { TintCell } from "./modelManifest";

export type Rgb = [number, number, number];

const SATURATION_KEEP = 0.72;
const LIFT_BELOW = 0.3;
const LIFT_KEEP = 0.5;

function toHsl([r, g, b]: Rgb): [number, number, number] {
  const [rr, gg, bb] = [r / 255, g / 255, b / 255];
  const max = Math.max(rr, gg, bb);
  const min = Math.min(rr, gg, bb);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h =
    max === rr ? ((gg - bb) / d + 6) % 6 : max === gg ? (bb - rr) / d + 2 : (rr - gg) / d + 4;
  return [h / 6, s, l];
}

function fromHsl(h: number, s: number, l: number): Rgb {
  const chroma = (1 - Math.abs(2 * l - 1)) * s;
  const sector = h * 6;
  const second = chroma * (1 - Math.abs((sector % 2) - 1));
  const base = l - chroma / 2;
  const [r, g, b] =
    sector < 1
      ? [chroma, second, 0]
      : sector < 2
        ? [second, chroma, 0]
        : sector < 3
          ? [0, chroma, second]
          : sector < 4
            ? [0, second, chroma]
            : sector < 5
              ? [second, 0, chroma]
              : [chroma, 0, second];
  return [r, g, b].map((value) => Math.round((value + base) * 255)) as Rgb;
}

export function pastelize(rgb: Rgb): Rgb {
  const [h, s, l] = toHsl(rgb);
  const lifted = l < LIFT_BELOW ? LIFT_BELOW - (LIFT_BELOW - l) * LIFT_KEEP : l;
  return fromHsl(h, s * SATURATION_KEEP, lifted);
}

export function pastelHex(hex: number): number {
  const [r, g, b] = pastelize([(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]);
  return (r << 16) | (g << 8) | b;
}

const luminance = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

// 칸 안의 밝기 차이(Kenney가 칠해 둔 음영)를 남기고 색만 바꿈
export function tintCell(
  pixels: Uint8ClampedArray,
  imageWidth: number,
  cell: TintCell,
  hex: number,
): void {
  const tint = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
  const each = (visit: (at: number) => void) => {
    for (let y = cell.y; y < cell.y + cell.height; y++) {
      for (let x = cell.x; x < cell.x + cell.width; x++) visit((y * imageWidth + x) * 4);
    }
  };
  let total = 0;
  each((at) => {
    total += luminance(pixels[at], pixels[at + 1], pixels[at + 2]);
  });
  const average = total / (cell.width * cell.height);
  each((at) => {
    const ratio = average > 0 ? luminance(pixels[at], pixels[at + 1], pixels[at + 2]) / average : 1;
    for (let k = 0; k < 3; k++) pixels[at + k] = Math.round(tint[k] * ratio);
  });
}
