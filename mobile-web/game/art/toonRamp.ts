// 부드러운 만화 명암. 빛을 받는 정도(0: 빛 반대, 1: 정면)에 따라 3단 밝기를 고르고 단 사이 경계는 soft 폭으로 흐림
export const TOON_RAMP = {
  tones: [0.75, 0.9, 1],
  edges: [0.42, 0.62],
  soft: 0.07,
  size: 64,
};

const smoothstep = (from: number, to: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

export function toonTone(lit: number): number {
  const { tones, edges, soft } = TOON_RAMP;
  let tone = tones[0];
  edges.forEach((edge, i) => {
    tone += (tones[i + 1] - tones[i]) * smoothstep(edge - soft, edge + soft, lit);
  });
  return tone;
}

// 재질의 gradientMap으로 쓰는 한 줄짜리 밝기 값(0~255)
export function toonRampBytes(): Uint8Array {
  const { size } = TOON_RAMP;
  return Uint8Array.from({ length: size }, (_, i) => Math.round(toonTone((i + 0.5) / size) * 255));
}
