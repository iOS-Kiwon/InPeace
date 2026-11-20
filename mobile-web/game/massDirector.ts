import type { FlowEvent } from "./experienceFlow";
import { SCENES, gestureSeconds, type GestureKind } from "./massScript";

export type MassState = {
  leadIn: number;
  scene: number;
  sceneElapsed: number;
  gesture: { kind: GestureKind; elapsed: number } | null;
  gestureDone: boolean;
  // 회중 자세. 0은 앉음, 1은 섬
  standing: number;
  ended: boolean;
};

// 앉는 동작과 1인칭 전환이 끝난 뒤 첫 장면을 시작함
export const MASS_LEAD_IN_SECONDS = 2;
export const POSTURE_SECONDS = 0.8;

export function startMass(): MassState {
  return {
    leadIn: MASS_LEAD_IN_SECONDS,
    scene: 0,
    sceneElapsed: 0,
    gesture: null,
    gestureDone: false,
    standing: 0,
    ended: false,
  };
}

export function congregationStands(state: MassState): boolean {
  if (state.leadIn > 0 || state.ended) return false;
  return SCENES[state.scene].posture === "STAND";
}

function approach(current: number, target: number, step: number): number {
  return current < target ? Math.min(target, current + step) : Math.max(target, current - step);
}

// 시연 중에는 장면 시계를 멈춤. 시연 길이와 상관없이 장면마다 자막을 읽을 시간이 같게 함
export function stepMass(
  state: MassState,
  deltaSeconds: number,
): { state: MassState; events: FlowEvent[] } {
  const standing = approach(
    state.standing,
    congregationStands(state) ? 1 : 0,
    deltaSeconds / POSTURE_SECONDS,
  );
  const next: MassState = { ...state, standing };
  if (state.ended) return { state: next, events: [] };

  if (state.leadIn > 0) {
    return { state: { ...next, leadIn: Math.max(0, state.leadIn - deltaSeconds) }, events: [] };
  }

  if (state.gesture) {
    const elapsed = state.gesture.elapsed + deltaSeconds;
    if (elapsed < gestureSeconds(state.gesture.kind)) {
      return { state: { ...next, gesture: { ...state.gesture, elapsed } }, events: [] };
    }
    return {
      state: { ...next, gesture: null, gestureDone: true },
      events: [{ type: "GESTURE_ENDED" }],
    };
  }

  const scene = SCENES[state.scene];
  const sceneElapsed = state.sceneElapsed + deltaSeconds;
  if (scene.gesture && !state.gestureDone && sceneElapsed >= scene.gesture.at) {
    return {
      state: {
        ...next,
        sceneElapsed: scene.gesture.at,
        gesture: { kind: scene.gesture.kind, elapsed: 0 },
      },
      events: [{ type: "GESTURE_STARTED" }],
    };
  }
  if (sceneElapsed < scene.seconds) return { state: { ...next, sceneElapsed }, events: [] };

  if (state.scene + 1 >= SCENES.length) {
    return {
      state: { ...next, sceneElapsed: scene.seconds, ended: true },
      events: [{ type: "MASS_ENDED" }],
    };
  }
  return {
    state: {
      ...next,
      scene: state.scene + 1,
      sceneElapsed: sceneElapsed - scene.seconds,
      gestureDone: false,
    },
    events: [],
  };
}

export function totalMassSeconds(): number {
  return (
    MASS_LEAD_IN_SECONDS +
    SCENES.reduce(
      (sum, scene) => sum + scene.seconds + (scene.gesture ? gestureSeconds(scene.gesture.kind) : 0),
      0,
    )
  );
}
