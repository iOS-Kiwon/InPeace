import type { CameraView } from "./experienceFlow";

export type Effects = {
  // 화면 픽셀 비율 상한
  pixelRatio: number;
  // 구석 그늘. 화면 해상도에 곱하는 배율
  ao: number;
  // 밝은 곳 빛 번짐. 화면 해상도에 곱하는 배율, 0이면 끔
  bloom: number;
  // 3인칭에서 먼 곳(화면 위쪽)을 살짝 흐리는 미니어처 느낌
  miniature: boolean;
  // 성당 창으로 드는 햇살 줄기
  shafts: boolean;
  // 햇살 줄기 속에 떠다니는 먼지
  dust: boolean;
};

// 화질 단계. 0이 가장 좋고, 느리면 한 단계씩 내려감. 끄는 순서는 없어도 덜 아쉬운 것부터: 먼지 → 먼 곳 흐림 → 빛 번짐 → 픽셀 비율 → 햇살 줄기
// 햇살 줄기는 화면을 반투명하게 덮어 픽셀 비율이 낮을수록 싸지므로 마지막에 끔
// 구석 그늘은 장난감의 둥근 가장자리마다 점무늬 테두리를 남기고, 테두리가 사라질 만큼 약하게 하면 그늘이 보이지 않아 모든 단계에서 끔
export const QUALITY_LEVELS: readonly Effects[] = [
  { pixelRatio: 2, ao: 0, bloom: 0.5, miniature: true, shafts: true, dust: true },
  { pixelRatio: 2, ao: 0, bloom: 0.5, miniature: true, shafts: true, dust: false },
  { pixelRatio: 1.75, ao: 0, bloom: 0.5, miniature: false, shafts: true, dust: false },
  { pixelRatio: 1.5, ao: 0, bloom: 0, miniature: false, shafts: true, dust: false },
  { pixelRatio: 1, ao: 0, bloom: 0, miniature: false, shafts: false, dust: false },
];

export type Device = {
  mobile: boolean;
  // navigator.hardwareConcurrency. 모르면 0
  cores: number;
  // navigator.deviceMemory(GB). 모르면 0
  memory: number;
};

// 처음 고르는 단계. 데스크톱과 넉넉한 휴대폰은 다 켜고, 약한 휴대폰일수록 낮은 단계에서 시작
export function initialQuality({ mobile, cores, memory }: Device): number {
  if (!mobile) return cores > 0 && cores < 4 ? 2 : 0;
  if (cores >= 6 && (memory === 0 || memory >= 4)) return 0;
  if (cores >= 4) return 2;
  return 3;
}

// 한 번 재는 동안 실제 프레임 간격의 평균이 이보다 길면 느린 것. 저전력으로 30fps에 묶인 기기(33ms)는 느린 것으로 치지 않음
export const SLOW_FRAME_MS = 40;
// 프레임 간격을 모아 평균 내는 길이
export const WINDOW_SECONDS = 3;
// 장소 전환, 첫 그림, 탭 복귀 뒤 이만큼은 재지 않음. 셰이더를 처음 만들며 생기는 멈칫으로 단계가 내려가지 않게
export const GRACE_SECONDS = 4;
// 이만큼 잇달아 느려야 한 단계 내림
export const SLOW_WINDOWS = 2;

export type QualityWatch = {
  level: number;
  grace: number;
  windowSeconds: number;
  windowFrames: number;
  slowStreak: number;
};

export function startWatch(level: number): QualityWatch {
  return { level, grace: GRACE_SECONDS, windowSeconds: 0, windowFrames: 0, slowStreak: 0 };
}

// 셰이더 준비 멈칫이 섞이지 않게 처음부터 다시 잼
export function holdWatch(watch: QualityWatch): QualityWatch {
  return { ...watch, grace: GRACE_SECONDS, windowSeconds: 0, windowFrames: 0, slowStreak: 0 };
}

// 프레임 하나의 실제 간격(초)을 넣음. 느린 평균이 잇달아 나오면 한 단계 내리고, 올리지는 않아 화질이 오르내리며 깜빡이지 않음
export function watchFrame(watch: QualityWatch, frameSeconds: number): QualityWatch {
  if (watch.grace > 0) return { ...watch, grace: watch.grace - frameSeconds };
  const windowSeconds = watch.windowSeconds + frameSeconds;
  const windowFrames = watch.windowFrames + 1;
  if (windowSeconds < WINDOW_SECONDS) return { ...watch, windowSeconds, windowFrames };
  const slow = (windowSeconds / windowFrames) * 1000 > SLOW_FRAME_MS;
  const slowStreak = slow ? watch.slowStreak + 1 : 0;
  if (slowStreak < SLOW_WINDOWS) return { ...watch, windowSeconds: 0, windowFrames: 0, slowStreak };
  // 내린 효과가 자리 잡는 동안은 다시 재지 않음
  return { ...startWatch(Math.min(QUALITY_LEVELS.length - 1, watch.level + 1)) };
}

// 지금 화면에 쓸 효과. 먼 곳 흐림은 뒤따라가는 3인칭에서만. 1인칭에서는 제대가 흐려지고, 시연에서는 내 머리가 흐려짐
export function effectsFor(level: number, view: CameraView): Effects {
  const effects = QUALITY_LEVELS[Math.min(QUALITY_LEVELS.length - 1, Math.max(0, level))];
  return { ...effects, miniature: effects.miniature && view === "THIRD_PERSON_FOLLOW" };
}
