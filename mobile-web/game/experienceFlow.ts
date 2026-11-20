export type FlowState =
  | "COURTYARD"
  | "CHURCH_PREP"
  | "MASS"
  | "GESTURE"
  | "POST_MASS";

export type FlowEvent =
  | { type: "DOOR_PASSED" }
  | { type: "SIT_REQUESTED"; nearPew: boolean }
  | { type: "GESTURE_STARTED" }
  | { type: "GESTURE_ENDED" }
  | { type: "MASS_ENDED" };

export type CameraView =
  | "THIRD_PERSON_FOLLOW"
  | "FIRST_PERSON"
  | "GESTURE_THIRD_PERSON";

export type MoveDecision =
  | { kind: "BLOCKED" }
  | { kind: "WALK"; speed: number; notice: string | null }
  | { kind: "RUN"; speed: number };

export type FlowTransition = {
  state: FlowState;
  changed: boolean;
  notice: string | null;
};

export const INITIAL_FLOW_STATE: FlowState = "COURTYARD";

// 맵 좌표 1칸을 1초에 가는 수
export const WALK_SPEED = 2.2;
export const RUN_SPEED = 4.6;

export const NOTICE_CHURCH_ENTERED =
  "미사 시작 전입니다. 자리로 이동하여 자리에 앉으세요.";
export const NOTICE_NO_RUNNING_INDOORS = "성당 안에서는 뛰지 않아요";

type StateRules = {
  tapMove: boolean;
  run: boolean;
  camera: CameraView;
  sitButton: boolean;
};

const RULES: Record<FlowState, StateRules> = {
  COURTYARD: {
    tapMove: true,
    run: true,
    camera: "THIRD_PERSON_FOLLOW",
    sitButton: false,
  },
  CHURCH_PREP: {
    tapMove: true,
    run: false,
    camera: "THIRD_PERSON_FOLLOW",
    sitButton: true,
  },
  MASS: {
    tapMove: false,
    run: false,
    camera: "FIRST_PERSON",
    sitButton: false,
  },
  GESTURE: {
    tapMove: false,
    run: false,
    camera: "GESTURE_THIRD_PERSON",
    sitButton: false,
  },
  POST_MASS: {
    tapMove: true,
    run: false,
    camera: "THIRD_PERSON_FOLLOW",
    sitButton: false,
  },
};

export function canTapMove(state: FlowState): boolean {
  return RULES[state].tapMove;
}

export function cameraViewOf(state: FlowState): CameraView {
  return RULES[state].camera;
}

// 신자석과의 거리 조건은 포함하지 않음. 거리는 SIT_REQUESTED의 nearPew로 받음
export function canShowSitButton(state: FlowState): boolean {
  return RULES[state].sitButton;
}

export function decideMove(state: FlowState, wantsRun: boolean): MoveDecision {
  const rules = RULES[state];
  if (!rules.tapMove) return { kind: "BLOCKED" };
  if (!wantsRun) return { kind: "WALK", speed: WALK_SPEED, notice: null };
  if (rules.run) return { kind: "RUN", speed: RUN_SPEED };
  return { kind: "WALK", speed: WALK_SPEED, notice: NOTICE_NO_RUNNING_INDOORS };
}

function nextState(state: FlowState, event: FlowEvent): FlowState {
  switch (event.type) {
    case "DOOR_PASSED":
      if (state === "COURTYARD") return "CHURCH_PREP";
      if (state === "CHURCH_PREP" || state === "POST_MASS") return "COURTYARD";
      return state;
    case "SIT_REQUESTED":
      return state === "CHURCH_PREP" && event.nearPew ? "MASS" : state;
    case "GESTURE_STARTED":
      return state === "MASS" ? "GESTURE" : state;
    case "GESTURE_ENDED":
      return state === "GESTURE" ? "MASS" : state;
    case "MASS_ENDED":
      return state === "MASS" ? "POST_MASS" : state;
  }
}

export function transition(state: FlowState, event: FlowEvent): FlowTransition {
  const next = nextState(state, event);
  return {
    state: next,
    changed: next !== state,
    notice:
      state === "COURTYARD" && next === "CHURCH_PREP"
        ? NOTICE_CHURCH_ENTERED
        : null,
  };
}
