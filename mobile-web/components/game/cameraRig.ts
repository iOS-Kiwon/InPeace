import { Vector3, type PerspectiveCamera } from "three";
import type { CameraView } from "@/game/experienceFlow";
import { firstPersonVerticalFov } from "@/game/firstPersonView";
import {
  FOLLOW_BACK,
  FOLLOW_FOV_DEGREES,
  FOLLOW_HEIGHT,
  FOLLOW_LOOK_AHEAD,
  FOLLOW_LOOK_HEIGHT,
  followCameraX,
  type FollowRange,
} from "@/game/followCamera";
import { GESTURE_FOV_DEGREES, type GestureCamera } from "@/game/massStaging";
import type { Vec2 } from "@/game/worldMap";

export type CameraSubject = {
  position: Vec2;
  facing: Vec2;
  gaze: Vec2 | null;
  eyeHeight: number;
  gestureCamera: GestureCamera | null;
  followRange: FollowRange;
  aspect: number;
};

type Goal = { eye: Vector3; lookAt: Vector3; fov: number };
type GoalOf = (subject: CameraSubject, goal: Goal) => void;

const FOLLOW_SHARPNESS = 5;
const SWITCH_SECONDS = 1;
const SWITCH_ARC = 0.8;
const GAZE_HEIGHT = 1;

// 북쪽이 항상 화면 위. 캐릭터보다 북쪽을 바라봐서 가려는 쪽이 넓게 보임
const thirdPersonFollow: GoalOf = ({ position, followRange, aspect }, goal) => {
  const x = followCameraX(position.x, followRange, aspect);
  goal.eye.set(x, FOLLOW_HEIGHT, position.z + FOLLOW_BACK);
  goal.lookAt.set(x, FOLLOW_LOOK_HEIGHT, position.z - FOLLOW_LOOK_AHEAD);
  goal.fov = FOLLOW_FOV_DEGREES;
};

const firstPerson: GoalOf = ({ position, facing, gaze, eyeHeight, aspect }, goal) => {
  goal.eye.set(position.x, eyeHeight, position.z);
  const target = gaze ?? { x: position.x + facing.x * 10, z: position.z + facing.z * 10 };
  goal.lookAt.set(target.x, GAZE_HEIGHT, target.z);
  goal.fov = firstPersonVerticalFov(aspect);
};

const gestureThirdPerson: GoalOf = (subject, goal) => {
  const shot = subject.gestureCamera;
  if (!shot) return thirdPersonFollow(subject, goal);
  goal.eye.set(shot.eye.x, shot.eye.y, shot.eye.z);
  goal.lookAt.set(shot.target.x, shot.target.y, shot.target.z);
  goal.fov = GESTURE_FOV_DEGREES;
};

const GOAL_OF: Record<CameraView, GoalOf> = {
  THIRD_PERSON_FOLLOW: thirdPersonFollow,
  FIRST_PERSON: firstPerson,
  GESTURE_THIRD_PERSON: gestureThirdPerson,
};

export type CameraRig = {
  setView: (view: CameraView) => void;
  snap: (subject: CameraSubject) => void;
  update: (subject: CameraSubject, deltaSeconds: number) => void;
  // 지금 시점, 직전 시점, 지금 시점으로 넘어간 정도(0~1)
  progress: () => { view: CameraView; from: CameraView; amount: number };
};

const smoothstep = (t: number) => t * t * (3 - 2 * t);

export function createCameraRig(camera: PerspectiveCamera): CameraRig {
  let view: CameraView = "THIRD_PERSON_FOLLOW";
  let from: CameraView = view;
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

  const aim = (subject: CameraSubject) => GOAL_OF[view](subject, goal);

  return {
    progress: () => ({
      view,
      from,
      amount: switching ? smoothstep(Math.min(1, switching.elapsed / SWITCH_SECONDS)) : 1,
    }),
    setView: (next) => {
      if (next === view) return;
      from = view;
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
        const raw = Math.min(1, switching.elapsed / SWITCH_SECONDS);
        const t = smoothstep(raw);
        // 바라보는 곳을 먼저 돌리고 눈은 위로 휘어 지나가야 등받이·머리를 코앞에서 비추지 않음
        eye.lerpVectors(switching.eye, goal.eye, t);
        eye.y += Math.sin(Math.PI * t) * SWITCH_ARC;
        lookAt.lerpVectors(switching.lookAt, goal.lookAt, smoothstep(Math.min(1, raw * 2.5)));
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
