import type { ToyColor } from "./toyPalette";

export const PATTERN_SIZE = 256;
const SEED = 20261207;

export type PatternKind = "PLASTER" | "TILE" | "SLAB" | "GRASS" | "WOOD";

// channel: 무늬 텍스처의 RGBA 중 하나. meters: 무늬 한 장이 덮는 길이. amount: 밝기를 흔드는 폭
// 무늬 평균에서 밝기 1이 되도록 셰이더가 맞추므로 평균 밝기와 색은 그대로임
export const SURFACE_PATTERNS: Readonly<Record<PatternKind, { channel: 0 | 1 | 2 | 3; meters: number; amount: number }>> = {
  PLASTER: { channel: 0, meters: 3.2, amount: 0.17 },
  // 한 장에 돌 타일 2x2. 타일 한 변 1.2m
  TILE: { channel: 1, meters: 2.4, amount: 0.2 },
  SLAB: { channel: 0, meters: 1.1, amount: 0.19 },
  GRASS: { channel: 2, meters: 2.6, amount: 0.17 },
  WOOD: { channel: 3, meters: 1.6, amount: 0.17 },
};

export const PATTERN_OF: Partial<Record<ToyColor, PatternKind>> = {
  white: "PLASTER",
  wallShade: "PLASTER",
  plaza: "TILE",
  plazaTile: "TILE",
  pathStone: "SLAB",
  ground: "SLAB",
  grass: "GRASS",
  trunk: "WOOD",
};

function hash(x: number, y: number, salt: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(SEED + salt, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const wrap = (value: number, period: number) => ((value % period) + period) % period;

// 텍스처 한 장 안에서 periodX x periodY 칸으로 이어지는 값 잡음. 가장자리가 맞붙어 반복해도 이음매가 없음
function valueNoise(u: number, v: number, periodX: number, periodY: number, salt: number): number {
  const x = u * periodX;
  const y = v * periodY;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = smooth(x - x0);
  const fy = smooth(y - y0);
  const at = (i: number, j: number) => hash(wrap(x0 + i, periodX), wrap(y0 + j, periodY), salt);
  const top = at(0, 0) + (at(1, 0) - at(0, 0)) * fx;
  const bottom = at(0, 1) + (at(1, 1) - at(0, 1)) * fx;
  return top + (bottom - top) * fy;
}

function fbm(u: number, v: number, period: number, octaves: number, salt: number): number {
  let sum = 0;
  let weight = 0.5;
  let total = 0;
  for (let k = 0; k < octaves; k++) {
    const p = period * 2 ** k;
    sum += valueNoise(u, v, p, p, salt + k) * weight;
    total += weight;
    weight *= 0.55;
  }
  return sum / total;
}

function plaster(u: number, v: number): number {
  return fbm(u, v, 3, 2, 11);
}

// 타일마다 조금씩 다른 돌 색과 옅은 이음줄
function tile(u: number, v: number): number {
  const tiles = 2;
  const x = u * tiles;
  const y = v * tiles;
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  const edge = Math.min(x - tx, 1 - (x - tx), y - ty, 1 - (y - ty)) * (PATTERN_SIZE / tiles);
  const joint = Math.min(1, Math.max(0, (edge - 0.8) / 2.2));
  const tone = 0.7 + 0.2 * hash(tx, ty, 21) + 0.15 * (fbm(u, v, 4, 2, 23) - 0.5);
  return tone * (0.75 + 0.25 * joint);
}

function grass(u: number, v: number, dots: Float32Array): number {
  const blotch = fbm(u, v, 3, 2, 31);
  const x = Math.floor(u * PATTERN_SIZE);
  const y = Math.floor(v * PATTERN_SIZE);
  return Math.min(1, Math.max(0, blotch * 0.8 + dots[y * PATTERN_SIZE + x]));
}

// 풀 점. 밝은 점과 어두운 점을 섞어 평균이 거의 변하지 않음
function grassDots(): Float32Array {
  const dots = new Float32Array(PATTERN_SIZE * PATTERN_SIZE);
  for (let k = 0; k < 360; k++) {
    const cx = hash(k, 1, 41) * PATTERN_SIZE;
    const cy = hash(k, 2, 41) * PATTERN_SIZE;
    const sign = hash(k, 3, 41) < 0.6 ? 1 : -1;
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const px = Math.floor(cx) + dx;
        const py = Math.floor(cy) + dy;
        const fall = Math.max(0, 1 - Math.hypot(px + 0.5 - cx, py + 0.5 - cy) / 3.5);
        const x = wrap(px, PATTERN_SIZE);
        const y = wrap(py, PATTERN_SIZE);
        dots[y * PATTERN_SIZE + x] += sign * 0.22 * fall;
      }
    }
  }
  return dots;
}

// 결은 u 방향으로 길게 흐름
function wood(u: number, v: number): number {
  const warp = valueNoise(u, v, 2, 6, 51) * 1.4;
  const rings = 0.5 + 0.5 * Math.sin(2 * Math.PI * (v * 9 + warp));
  const streak = valueNoise(u, v, 3, 48, 53);
  return rings ** 1.6 * 0.7 + streak * 0.3;
}

function normalize(values: Float32Array): Float32Array {
  let low = Infinity;
  let high = -Infinity;
  for (const value of values) {
    low = Math.min(low, value);
    high = Math.max(high, value);
  }
  return values.map((value) => (value - low) / (high - low || 1));
}

// RGBA 순서로 PLASTER, TILE, GRASS, WOOD 무늬. 각 값 0~255
export function surfacePatternBytes(): Uint8Array {
  const count = PATTERN_SIZE * PATTERN_SIZE;
  const dots = grassDots();
  const fields = [plaster, tile, (u: number, v: number) => grass(u, v, dots), wood].map((field) => {
    const values = new Float32Array(count);
    for (let y = 0; y < PATTERN_SIZE; y++) {
      for (let x = 0; x < PATTERN_SIZE; x++) values[y * PATTERN_SIZE + x] = field((x + 0.5) / PATTERN_SIZE, (y + 0.5) / PATTERN_SIZE);
    }
    return normalize(values);
  });
  const bytes = new Uint8Array(count * 4);
  for (let k = 0; k < count; k++) for (let c = 0; c < 4; c++) bytes[k * 4 + c] = Math.round(fields[c][k] * 255);
  return bytes;
}

// 채널별 평균(0~1). 셰이더는 이 값에서 밝기 1이 되게 흔듦
export function patternCenters(bytes: Uint8Array): [number, number, number, number] {
  const sums = [0, 0, 0, 0];
  for (let k = 0; k < bytes.length; k++) sums[k % 4] += bytes[k];
  const count = bytes.length / 4;
  return sums.map((sum) => sum / count / 255) as [number, number, number, number];
}

// 무늬가 곱하는 밝기 배율의 가장 작은 값과 큰 값
export function brightnessRange(kind: PatternKind, centers: readonly number[]): [number, number] {
  const { channel, amount } = SURFACE_PATTERNS[kind];
  const center = centers[channel];
  return [1 - amount * center, 1 + amount * (1 - center)];
}
