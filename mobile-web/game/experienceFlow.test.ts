import { describe, expect, it } from "vitest";
import {
  INITIAL_FLOW_STATE,
  NOTICE_CHURCH_ENTERED,
  NOTICE_NO_RUNNING_INDOORS,
  RUN_SPEED,
  WALK_SPEED,
  cameraViewOf,
  canShowSitButton,
  canTapMove,
  decideMove,
  transition,
  type CameraView,
  type FlowEvent,
  type FlowState,
  type MoveDecision,
} from "./experienceFlow";

const DOOR: FlowEvent = { type: "DOOR_PASSED" };
const SIT_NEAR: FlowEvent = { type: "SIT_REQUESTED", nearPew: true };
const SIT_FAR: FlowEvent = { type: "SIT_REQUESTED", nearPew: false };
const GESTURE_START: FlowEvent = { type: "GESTURE_STARTED" };
const GESTURE_END: FlowEvent = { type: "GESTURE_ENDED" };
const MASS_END: FlowEvent = { type: "MASS_ENDED" };

const ALL_STATES: FlowState[] = [
  "COURTYARD",
  "CHURCH_PREP",
  "MASS",
  "GESTURE",
  "POST_MASS",
];

function run(start: FlowState, events: FlowEvent[]): FlowState[] {
  const visited: FlowState[] = [];
  let state = start;
  for (const event of events) {
    state = transition(state, event).state;
    visited.push(state);
  }
  return visited;
}

describe("기획안 4장 정상 경로", () => {
  it("앞마당에서 시작", () => {
    expect(INITIAL_FLOW_STATE).toBe("COURTYARD");
  });

  it("입장, 앉기, 몸동작 시연 3번, 미사 끝, 퇴장까지 순서대로 전환", () => {
    expect(
      run(INITIAL_FLOW_STATE, [
        DOOR,
        SIT_NEAR,
        GESTURE_START,
        GESTURE_END,
        GESTURE_START,
        GESTURE_END,
        GESTURE_START,
        GESTURE_END,
        MASS_END,
        DOOR,
      ]),
    ).toEqual([
      "CHURCH_PREP",
      "MASS",
      "GESTURE",
      "MASS",
      "GESTURE",
      "MASS",
      "GESTURE",
      "MASS",
      "POST_MASS",
      "COURTYARD",
    ]);
  });

  it("퇴장 뒤 다시 들어가면 미사 전 상태로 돌아가 다시 앉을 수 있음", () => {
    expect(run("POST_MASS", [DOOR, DOOR, SIT_NEAR])).toEqual([
      "COURTYARD",
      "CHURCH_PREP",
      "MASS",
    ]);
  });

  it("앉기 전에는 문으로 다시 앞마당에 나갈 수 있음", () => {
    expect(run("CHURCH_PREP", [DOOR])).toEqual(["COURTYARD"]);
  });
});

describe("입장 안내", () => {
  it("앞마당에서 실내로 들어가는 전환에만 안내 문구가 나옴", () => {
    expect(transition("COURTYARD", DOOR)).toEqual({
      state: "CHURCH_PREP",
      changed: true,
      notice: NOTICE_CHURCH_ENTERED,
    });
    expect(NOTICE_CHURCH_ENTERED).toBe(
      "미사 시작 전입니다. 자리로 이동하여 자리에 앉으세요.",
    );
  });

  it("그 밖의 전환과 무시된 사건에는 안내가 없음", () => {
    const events = [DOOR, SIT_NEAR, SIT_FAR, GESTURE_START, GESTURE_END, MASS_END];
    for (const state of ALL_STATES) {
      for (const event of events) {
        if (state === "COURTYARD" && event === DOOR) continue;
        expect(transition(state, event).notice).toBeNull();
      }
    }
  });
});

describe("모든 상태와 사건의 조합", () => {
  const stay = null;
  const table: Record<FlowState, Array<[FlowEvent, FlowState | null]>> = {
    COURTYARD: [
      [DOOR, "CHURCH_PREP"],
      [SIT_NEAR, stay],
      [SIT_FAR, stay],
      [GESTURE_START, stay],
      [GESTURE_END, stay],
      [MASS_END, stay],
    ],
    CHURCH_PREP: [
      [DOOR, "COURTYARD"],
      [SIT_NEAR, "MASS"],
      [SIT_FAR, stay],
      [GESTURE_START, stay],
      [GESTURE_END, stay],
      [MASS_END, stay],
    ],
    MASS: [
      [DOOR, stay],
      [SIT_NEAR, stay],
      [SIT_FAR, stay],
      [GESTURE_START, "GESTURE"],
      [GESTURE_END, stay],
      [MASS_END, "POST_MASS"],
    ],
    GESTURE: [
      [DOOR, stay],
      [SIT_NEAR, stay],
      [SIT_FAR, stay],
      [GESTURE_START, stay],
      [GESTURE_END, "MASS"],
      [MASS_END, stay],
    ],
    POST_MASS: [
      [DOOR, "COURTYARD"],
      [SIT_NEAR, stay],
      [SIT_FAR, stay],
      [GESTURE_START, stay],
      [GESTURE_END, stay],
      [MASS_END, stay],
    ],
  };

  for (const state of ALL_STATES) {
    for (const [event, expected] of table[state]) {
      const label =
        event.type === "SIT_REQUESTED"
          ? `${event.type}(nearPew=${event.nearPew})`
          : event.type;
      it(`${state} + ${label} -> ${expected ?? "무시"}`, () => {
        const result = transition(state, event);
        expect(result.state).toBe(expected ?? state);
        expect(result.changed).toBe(expected !== null);
      });
    }
  }
});

describe("연타", () => {
  it("앉기를 연달아 눌러도 MASS로 한 번만 전환", () => {
    const first = transition("CHURCH_PREP", SIT_NEAR);
    const second = transition(first.state, SIT_NEAR);
    const third = transition(second.state, SIT_NEAR);
    expect([first.changed, second.changed, third.changed]).toEqual([
      true,
      false,
      false,
    ]);
    expect(third.state).toBe("MASS");
  });

  it("몸동작 시연 중 앉기와 시연 시작이 또 와도 상태 유지", () => {
    expect(run("GESTURE", [SIT_NEAR, GESTURE_START, SIT_NEAR])).toEqual([
      "GESTURE",
      "GESTURE",
      "GESTURE",
    ]);
  });

  it("시연 끝과 미사 끝이 두 번 와도 한 번만 전환", () => {
    expect(run("GESTURE", [GESTURE_END, GESTURE_END])).toEqual(["MASS", "MASS"]);
    expect(run("MASS", [MASS_END, MASS_END])).toEqual([
      "POST_MASS",
      "POST_MASS",
    ]);
  });
});

describe("기획안 3장 표", () => {
  const walk: MoveDecision = { kind: "WALK", speed: WALK_SPEED, notice: null };
  const walkWithNotice: MoveDecision = {
    kind: "WALK",
    speed: WALK_SPEED,
    notice: NOTICE_NO_RUNNING_INDOORS,
  };
  const blocked: MoveDecision = { kind: "BLOCKED" };

  type Column = {
    tapMove: boolean;
    tap: MoveDecision;
    doubleTap: MoveDecision;
    camera: CameraView;
    sitButton: boolean;
  };

  const columns: Record<FlowState, Column> = {
    COURTYARD: {
      tapMove: true,
      tap: walk,
      doubleTap: { kind: "RUN", speed: RUN_SPEED },
      camera: "THIRD_PERSON_FOLLOW",
      sitButton: false,
    },
    CHURCH_PREP: {
      tapMove: true,
      tap: walk,
      doubleTap: walkWithNotice,
      camera: "THIRD_PERSON_FOLLOW",
      sitButton: true,
    },
    MASS: {
      tapMove: false,
      tap: blocked,
      doubleTap: blocked,
      camera: "FIRST_PERSON",
      sitButton: false,
    },
    GESTURE: {
      tapMove: false,
      tap: blocked,
      doubleTap: blocked,
      camera: "GESTURE_THIRD_PERSON",
      sitButton: false,
    },
    POST_MASS: {
      tapMove: true,
      tap: walk,
      doubleTap: walkWithNotice,
      camera: "THIRD_PERSON_FOLLOW",
      sitButton: false,
    },
  };

  for (const state of ALL_STATES) {
    const column = columns[state];
    describe(state, () => {
      it("탭 이동", () => {
        expect(canTapMove(state)).toBe(column.tapMove);
        expect(decideMove(state, false)).toEqual(column.tap);
      });
      it("더블탭 뛰기와 뛰기 예절 안내", () => {
        expect(decideMove(state, true)).toEqual(column.doubleTap);
      });
      it("기본 카메라", () => {
        expect(cameraViewOf(state)).toBe(column.camera);
      });
      it("앉기 버튼", () => {
        expect(canShowSitButton(state)).toBe(column.sitButton);
      });
    });
  }

  it("뛰기는 걷기보다 빠르고 안내 문구는 기획안 그대로", () => {
    expect(RUN_SPEED).toBeGreaterThan(WALK_SPEED);
    expect(NOTICE_NO_RUNNING_INDOORS).toBe("성당 안에서는 뛰지 않아요");
  });
});
