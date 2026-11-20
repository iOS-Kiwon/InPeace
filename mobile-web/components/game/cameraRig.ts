import { Vector3, type PerspectiveCamera } from "three";
import type { CameraView } from "@/game/experienceFlow";
import { FIRST_PERSON_EYE_HEIGHT, FIRST_PERSON_FOV_DEGREES } from "@/game/firstPersonView";
import type { Vec2 } from "@/game/worldMap";

export type CameraSubject = { position: Vec2; facing: Vec2; gaze: Vec2 | null };

type Goal = { eye: Vector3; lookAt: Vector3; fov: number };
type GoalOf = (subject: CameraSubject, goal: Goal) => void;

const FOLLOW_SHARPNESS = 5;
const SWITCH_SECONDS = 1;
const GAZE_HEIGHT = 1;

// 북쪽이 항상 화면 위. 캐릭터보다 북쪽을 바라봐서 가려는 쪽이 넓게 보임
const thirdPersonFollow: GoalOf = ({ position }, goal) => {
  goal.eye.set(position.x, 12, position.z + 10);
  goal.lookAt.set(position.x, 1, position.z - 3.5);
  goal.fov = 58;
};

const firstPerson: GoalOf = ({ position, facing, gaze }, goal) => {
  goal.eye.set(position.x, FIRST_PERSON_EYE_HEIGHT, position.z);
  const target = gaze ?? { x: position.x + facing.x * 10, z: position.z + facing.z * 10 };
  goal.lookAt.set(target.x, GAZE_HEIGHT, target.z);
  goal.fov = FIRST_PERSON_FOV_DEGREES;
};

const GOAL_OF: Partial<Record<CameraView, GoalOf>> = {
  THIRD_PERSON_FOLLOW: thirdPersonFollow,
  FIRST_PERSON: firstPerson,
};

export type CameraRig = {
  setView: (view: CameraView) => void;
  snap: (subject: CameraSubject) => void;
  update: (subject: CameraSubject, deltaSeconds: number) => void;
  // 지금 시점과, 그 시점으로 넘어간 정도(0~1)
  progress: () => { view: CameraView; amount: number };
};

const smoothstep = (t: number) => t * t * (3 - 2 * t);

export function createCameraRig(camera: PerspectiveCamera): CameraRig {
  let view: CameraView = "THIRD_PERSON_FOLLOW";
  const goal: Goal = { eye: new Vector3(), lookAt: new Vector3(), fov: camera.fov };
  const eye = new Vector3();
  const lookAt = new Vector3();
  let fov = camera.fov;
  // 시점이 바뀔 때는 따라붙기 대신 정해진 시간 동안 출발점에서 목표까지 이어 감
  let switching: { eye: Vector3; lookAt: Vector3; fov: number; elapsed: number } | null = null;

  const apply = () => {
    camera.position.copy(eye);
    camera.lookAt(lookAt);
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  };

  const aim = (subject: CameraSubject) => (GOAL_OF[view] ?? thirdPersonFollow)(subject, goal);

  return {
    progress: () => ({
      view,
      amount: switching ? smoothstep(Math.min(1, switching.elapsed / SWITCH_SECONDS)) : 1,
    }),
    setView: (next) => {
      if (next === view) return;
      view = next;
      switching = { eye: eye.clone(), lookAt: lookAt.clone(), fov, elapsed: 0 };
    },
    snap: (subject) => {
      aim(subject);
      switching = null;
      eye.copy(goal.eye);
      lookAt.copy(goal.lookAt);
      fov = goal.fov;
      apply();
    },
    update: (subject, deltaSeconds) => {
      aim(subject);
      if (switching) {
        switching.elapsed += deltaSeconds;
        const t = smoothstep(Math.min(1, switching.elapsed / SWITCH_SECONDS));
        eye.lerpVectors(switching.eye, goal.eye, t);
        lookAt.lerpVectors(switching.lookAt, goal.lookAt, t);
        fov = switching.fov + (goal.fov - switching.fov) * t;
        if (t === 1) switching = null;
      } else {
        // 프레임 간격이 달라져도 따라붙는 빠르기가 같도록 지수 감쇠
        const blend = 1 - Math.exp(-FOLLOW_SHARPNESS * deltaSeconds);
        eye.lerp(goal.eye, blend);
        lookAt.lerp(goal.lookAt, blend);
        fov += (goal.fov - fov) * blend;
      }
      apply();
    },
  };
}
