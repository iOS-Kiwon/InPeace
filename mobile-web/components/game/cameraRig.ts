import { Vector3, type PerspectiveCamera } from "three";
import type { CameraView } from "@/game/experienceFlow";
import type { Vec2 } from "@/game/worldMap";

export type CameraSubject = { position: Vec2; facing: Vec2 };

type Goal = { eye: Vector3; lookAt: Vector3 };
type GoalOf = (subject: CameraSubject, goal: Goal) => void;

const FOLLOW_SHARPNESS = 5;

// 북쪽이 항상 화면 위. 캐릭터보다 북쪽을 바라봐서 가려는 쪽이 넓게 보임
const thirdPersonFollow: GoalOf = ({ position }, goal) => {
  goal.eye.set(position.x, 12, position.z + 10);
  goal.lookAt.set(position.x, 1, position.z - 3.5);
};

const GOAL_OF: Partial<Record<CameraView, GoalOf>> = {
  THIRD_PERSON_FOLLOW: thirdPersonFollow,
};

export type CameraRig = {
  setView: (view: CameraView) => void;
  snap: (subject: CameraSubject) => void;
  update: (subject: CameraSubject, deltaSeconds: number) => void;
};

export function createCameraRig(camera: PerspectiveCamera): CameraRig {
  let view: CameraView = "THIRD_PERSON_FOLLOW";
  const goal: Goal = { eye: new Vector3(), lookAt: new Vector3() };
  const eye = new Vector3();
  const lookAt = new Vector3();

  const move = (subject: CameraSubject, blend: number) => {
    (GOAL_OF[view] ?? thirdPersonFollow)(subject, goal);
    eye.lerp(goal.eye, blend);
    lookAt.lerp(goal.lookAt, blend);
    camera.position.copy(eye);
    camera.lookAt(lookAt);
  };

  return {
    setView: (next) => {
      view = next;
    },
    snap: (subject) => move(subject, 1),
    // 프레임 간격이 달라져도 따라붙는 빠르기가 같도록 지수 감쇠
    update: (subject, deltaSeconds) =>
      move(subject, 1 - Math.exp(-FOLLOW_SHARPNESS * deltaSeconds)),
  };
}
