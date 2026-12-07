import { describe, expect, it } from "vitest";
import {
  GRACE_SECONDS,
  QUALITY_LEVELS,
  SLOW_FRAME_MS,
  SLOW_WINDOWS,
  WINDOW_SECONDS,
  effectsFor,
  holdWatch,
  initialQuality,
  startWatch,
  watchFrame,
  type Effects,
  type QualityWatch,
} from "./renderQuality";

// seconds 동안 frameMs 간격으로 프레임을 넣음
function run(watch: QualityWatch, seconds: number, frameMs: number): QualityWatch {
  let next = watch;
  for (let t = 0; t < seconds; t += frameMs / 1000) next = watchFrame(next, frameMs / 1000);
  return next;
}

const last = QUALITY_LEVELS.length - 1;

describe("화질 단계", () => {
  it("데스크톱과 넉넉한 휴대폰은 다 켜고, 약한 휴대폰일수록 낮은 단계", () => {
    expect(initialQuality({ mobile: false, cores: 8, memory: 16 })).toBe(0);
    expect(initialQuality({ mobile: false, cores: 0, memory: 0 })).toBe(0);
    expect(initialQuality({ mobile: true, cores: 8, memory: 6 })).toBe(0);
    expect(initialQuality({ mobile: true, cores: 6, memory: 0 })).toBe(0);
    expect(initialQuality({ mobile: true, cores: 6, memory: 3 })).toBe(2);
    expect(initialQuality({ mobile: true, cores: 4, memory: 2 })).toBe(2);
    expect(initialQuality({ mobile: true, cores: 2, memory: 2 })).toBe(3);
    expect(initialQuality({ mobile: false, cores: 2, memory: 0 })).toBe(2);
  });

  it("구석 그늘은 점무늬 테두리 때문에 모든 단계에서 끔", () => {
    for (const effects of QUALITY_LEVELS) expect(effects.ao).toBe(0);
  });

  it("60fps와 저전력 30fps 고정 기기는 오래 써도 내려가지 않음", () => {
    expect(run(startWatch(0), 120, 1000 / 60).level).toBe(0);
    expect(run(startWatch(0), 120, 1000 / 30).level).toBe(0);
    expect(1000 / 30).toBeLessThan(SLOW_FRAME_MS);
  });

  it("느리면 처음 기다림이 지나고 두 번 잇달아 느릴 때 한 단계 내리고, 내린 뒤에는 다시 기다림", () => {
    const slow = SLOW_FRAME_MS + 10;
    const firstDrop = GRACE_SECONDS + WINDOW_SECONDS * SLOW_WINDOWS;
    expect(run(startWatch(0), firstDrop - 0.5, slow).level).toBe(0);
    const dropped = run(startWatch(0), firstDrop + 0.2, slow);
    expect(dropped.level).toBe(1);
    expect(run(dropped, firstDrop - 0.5, slow).level).toBe(1);
    expect(run(dropped, firstDrop + 0.2, slow).level).toBe(2);
  });

  it("셰이더를 처음 만드는 한 번의 긴 멈칫은 평균에 묻혀 내려가지 않음", () => {
    let watch = run(startWatch(0), GRACE_SECONDS + 1, 1000 / 60);
    watch = watchFrame(watch, 0.6);
    watch = run(watch, WINDOW_SECONDS * 3, 1000 / 60);
    expect(watch.level).toBe(0);
  });

  it("장소를 옮기거나 탭이 돌아오면 재기를 처음부터 다시 함", () => {
    const slow = SLOW_FRAME_MS + 10;
    let watch = run(startWatch(0), GRACE_SECONDS + WINDOW_SECONDS + 0.2, slow);
    expect(watch.slowStreak).toBe(1);
    watch = holdWatch(watch);
    expect(watch.slowStreak).toBe(0);
    // 다시 기다림이 지나고 두 번 느려야 내림
    expect(run(watch, GRACE_SECONDS + WINDOW_SECONDS + 0.2, slow).level).toBe(0);
  });

  it("맨 아래 단계에서는 더 내려가지 않음", () => {
    expect(run(startWatch(last), 60, 100).level).toBe(last);
  });

  it("단계를 내릴 때마다 효과는 줄기만 하고, 끄는 순서는 먼지, 먼 곳 흐림, 빛 번짐, 햇살 줄기", () => {
    const turnedOff = (a: Effects, b: Effects) =>
      [
        a.ao > 0 && b.ao === 0 ? "ao" : null,
        a.dust && !b.dust ? "dust" : null,
        a.shafts && !b.shafts ? "shafts" : null,
        a.miniature && !b.miniature ? "miniature" : null,
        a.bloom > 0 && b.bloom === 0 ? "bloom" : null,
      ].filter(Boolean);
    const order: string[] = [];
    for (let level = 1; level <= last; level++) {
      const [a, b] = [QUALITY_LEVELS[level - 1], QUALITY_LEVELS[level]];
      expect(b.pixelRatio, `${level}`).toBeLessThanOrEqual(a.pixelRatio);
      expect(b.ao, `${level}`).toBeLessThanOrEqual(a.ao);
      expect(b.bloom, `${level}`).toBeLessThanOrEqual(a.bloom);
      expect(Number(b.miniature), `${level}`).toBeLessThanOrEqual(Number(a.miniature));
      expect(Number(b.shafts), `${level}`).toBeLessThanOrEqual(Number(a.shafts));
      expect(Number(b.dust), `${level}`).toBeLessThanOrEqual(Number(a.dust));
      // 먼지는 햇살 줄기 속에서만 보임
      expect(!b.dust || b.shafts, `${level}`).toBe(true);
      order.push(...(turnedOff(a, b) as string[]));
    }
    expect(order).toEqual(["dust", "miniature", "bloom", "shafts"]);
    expect(QUALITY_LEVELS[0]).toMatchObject({ shafts: true, dust: true });
    expect(QUALITY_LEVELS[last]).toEqual({ pixelRatio: 1, ao: 0, bloom: 0, miniature: false, shafts: false, dust: false });
  });

  it("먼 곳 흐림은 뒤따라가는 3인칭에서만. 1인칭 미사 화면과 시연에서는 끔", () => {
    expect(effectsFor(0, "THIRD_PERSON_FOLLOW").miniature).toBe(true);
    expect(effectsFor(0, "FIRST_PERSON").miniature).toBe(false);
    expect(effectsFor(0, "GESTURE_THIRD_PERSON").miniature).toBe(false);
    // 다른 효과는 보기와 상관없음
    expect(effectsFor(0, "FIRST_PERSON")).toEqual({ ...QUALITY_LEVELS[0], miniature: false });
  });

  it("범위 밖 단계는 가장 가까운 단계로", () => {
    expect(effectsFor(-3, "FIRST_PERSON")).toEqual({ ...QUALITY_LEVELS[0], miniature: false });
    expect(effectsFor(99, "THIRD_PERSON_FOLLOW")).toEqual(QUALITY_LEVELS[last]);
  });
});
