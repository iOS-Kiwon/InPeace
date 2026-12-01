import { describe, expect, it } from "vitest";
import type { FlowEvent } from "./experienceFlow";
import {
  MASS_LEAD_IN_SECONDS,
  POSTURE_SECONDS,
  startMass,
  stepMass,
  totalMassSeconds,
  type MassState,
} from "./massDirector";
import { GESTURE_KEYFRAMES, SCENES, gestureSeconds, handAt, type BodySpot, type GestureKind } from "./massScript";

const STEP = 1 / 30;

type Mark = { t: number; event: FlowEvent["type"] | "SCENE"; scene: number };

function runAll(): { marks: Mark[]; states: Array<{ t: number; state: MassState }> } {
  let state = startMass();
  const marks: Mark[] = [];
  const states: Array<{ t: number; state: MassState }> = [];
  for (let t = 0; t < 200; t += STEP) {
    const before = state.scene;
    const result = stepMass(state, STEP);
    state = result.state;
    states.push({ t: t + STEP, state });
    if (state.scene !== before) marks.push({ t: t + STEP, event: "SCENE", scene: state.scene });
    for (const event of result.events) marks.push({ t: t + STEP, event: event.type, scene: state.scene });
    if (state.ended && marks.some((mark) => mark.event === "MASS_ENDED")) break;
  }
  return { marks, states };
}

describe("미사 장면 데이터", () => {
  it("기획안 5장의 장면 8개가 순서대로", () => {
    expect(SCENES.map((scene) => scene.name)).toEqual([
      "입당",
      "성호와 인사",
      "참회 예식",
      "자비송·대영광송·본기도",
      "독서·화답송",
      "복음 선포",
      "강론",
      "신앙 고백·보편 지향 기도",
    ]);
    expect(SCENES.map((scene) => scene.part)).toEqual([
      "시작 예식",
      "시작 예식",
      "시작 예식",
      "시작 예식",
      "말씀 전례",
      "말씀 전례",
      "말씀 전례",
      "말씀 전례",
    ]);
  });

  it("장면마다 회중 자세가 기획안 표와 같음", () => {
    expect(SCENES.map((scene) => scene.posture)).toEqual([
      "STAND",
      "STAND",
      "STAND",
      "STAND",
      "SIT",
      "STAND",
      "SIT",
      "STAND",
    ]);
  });

  it("몸동작은 성호와 인사, 참회 예식, 복음 선포에만", () => {
    expect(SCENES.map((scene) => scene.gesture?.kind ?? null)).toEqual([
      null,
      "SIGN_OF_CROSS",
      "BREAST_STRIKE",
      null,
      null,
      "SMALL_CROSSES",
      null,
      null,
    ]);
  });

  it("장면 길이 6~14초, 전체 1분 30초~2분, 자막은 짧게", () => {
    for (const scene of SCENES) {
      expect(scene.seconds).toBeGreaterThanOrEqual(6);
      expect(scene.seconds).toBeLessThanOrEqual(14);
      expect(scene.subtitle.length).toBeLessThanOrEqual(50);
    }
    expect(totalMassSeconds()).toBeGreaterThanOrEqual(90);
    expect(totalMassSeconds()).toBeLessThanOrEqual(120);
  });
});

function spotsVisited(kind: GestureKind): BodySpot[] {
  const visited: BodySpot[] = [];
  for (let t = 0.01; t < 6; t += 0.01) {
    const { to } = handAt(kind, t);
    if (visited[visited.length - 1] !== to) visited.push(to);
  }
  return visited;
}

describe("몸동작 순서", () => {
  it("성호: 이마, 가슴, 왼쪽 어깨, 오른쪽 어깨 뒤 합장", () => {
    expect(spotsVisited("SIGN_OF_CROSS")).toEqual([
      "FOREHEAD",
      "CHEST",
      "LEFT_SHOULDER",
      "RIGHT_SHOULDER",
      "PRAY",
      "REST",
    ]);
  });

  it("합장은 약 1초 멈춤", () => {
    const frames = GESTURE_KEYFRAMES.SIGN_OF_CROSS.filter((frame) => frame.spot === "PRAY");
    expect(frames[frames.length - 1].at - frames[0].at).toBeCloseTo(1, 1);
  });

  it("가슴 치기: 가슴을 세 번", () => {
    const visited = spotsVisited("BREAST_STRIKE");
    expect(visited.filter((spot) => spot === "CHEST")).toHaveLength(3);
    expect(visited.every((spot) => spot.startsWith("CHEST") || spot === "REST")).toBe(true);
  });

  it("작은 십자: 이마, 입술, 가슴 차례로 세로 획 뒤 가로 획", () => {
    const strokes = spotsVisited("SMALL_CROSSES").filter((spot) => spot !== "REST");
    expect(strokes).toEqual(
      ["FOREHEAD", "LIPS", "CHEST"].flatMap((part) =>
        ["UP", "DOWN", "LEFT", "RIGHT"].map((stroke) => `${part}_${stroke}`),
      ),
    );
  });
});

describe("미사 진행", () => {
  const { marks, states } = runAll();
  const events = marks.filter((mark) => mark.event !== "SCENE");

  it("시작 뒤 잠시 앉아 있다가 첫 장면에서 일어섬", () => {
    const early = states.find((entry) => entry.t > MASS_LEAD_IN_SECONDS - 0.1)!;
    expect(early.state.standing).toBe(0);
    const stood = states.find((entry) => entry.t > MASS_LEAD_IN_SECONDS + POSTURE_SECONDS + 0.1)!;
    expect(stood.state.standing).toBe(1);
  });

  it("장면이 정해진 시간에 넘어가고, 몸동작 시연 동안은 장면 시계가 멈춤", () => {
    const sceneMarks = marks.filter((mark) => mark.event === "SCENE");
    expect(sceneMarks.map((mark) => mark.scene)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    let expected = MASS_LEAD_IN_SECONDS;
    sceneMarks.forEach((mark, i) => {
      const scene = SCENES[i];
      expected += scene.seconds + (scene.gesture ? gestureSeconds(scene.gesture.kind) : 0);
      expect(mark.t).toBeCloseTo(expected, 0);
    });
  });

  it("몸동작 장면마다 시연 시작과 끝, 마지막에 미사 끝이 한 번씩", () => {
    expect(events.map((mark) => `${mark.event}@${mark.scene}`)).toEqual([
      "GESTURE_STARTED@1",
      "GESTURE_ENDED@1",
      "GESTURE_STARTED@2",
      "GESTURE_ENDED@2",
      "GESTURE_STARTED@5",
      "GESTURE_ENDED@5",
      "MASS_ENDED@7",
    ]);
    const sign = events[0];
    const sceneOneStart = marks.find((mark) => mark.event === "SCENE" && mark.scene === 1)!;
    expect(sign.t - sceneOneStart.t).toBeCloseTo(SCENES[1].gesture!.at, 0);
    expect(events[1].t - sign.t).toBeCloseTo(gestureSeconds("SIGN_OF_CROSS"), 0);
  });

  it("끝난 뒤에는 더 이상 사건이 없고 회중은 앉음", () => {
    let state = states[states.length - 1].state;
    for (let i = 0; i < 90; i++) {
      const result = stepMass(state, STEP);
      expect(result.events).toEqual([]);
      state = result.state;
    }
    expect(state.standing).toBe(0);
  });
});
