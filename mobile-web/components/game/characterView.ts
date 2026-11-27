import {
  AnimationClip,
  AnimationMixer,
  CircleGeometry,
  CylinderGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  Raycaster,
  Vector3,
  type AnimationAction,
  type Object3D,
  type SkinnedMesh,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Look } from "@/game/art/looks";
import { solveArm, type Vec3 } from "@/game/armReach";
import {
  BODY_RADIUS,
  CHARACTER_SCALE,
  ELBOW_POLE,
  FOREARM,
  FOREARM_RADIUS,
  HAND_LENGTH,
  HAND_HALF_DEPTH,
  SIT_LIFT,
  UPPER_ARM,
  WRIST_RADIUS,
  touchLandmarks,
} from "@/game/bodyScale";
import { CHARACTER_FOREHEAD } from "@/game/art/modelManifest";
import { handAt, type BodySpot } from "@/game/massScript";
import type { GestureMotion } from "@/game/massStaging";
import type { Gait } from "@/game/session";
import type { Vec2 } from "@/game/worldMap";
import { castShadows } from "./lighting";
import type { ModelLibrary } from "./modelLibrary";
import { wearVestment } from "./vestments";

export type CharacterView = {
  group: Group;
  // sit은 0(서 있음)에서 1(다 앉음)까지
  setPose: (
    position: Vec2,
    facing: Vec2,
    gait: Gait,
    sit: number,
    gesture: GestureMotion | null,
  ) => void;
  snapPose: (position: Vec2, facing: Vec2) => void;
  animate: (deltaSeconds: number) => void;
  // 동작 확인용. 덧붙인 손의 손끝과 지금 짚어야 할 곳의 월드 좌표. 손을 쓰지 않는 동안은 null
  handReach: () => { hand: Vec3; spot: Vec3; weight: number } | null;
  dispose: () => void;
};

const TURN_SHARPNESS = 14;
const GAIT_SHARPNESS = 10;
const GAIT_CLIP: Record<Gait, string> = { IDLE: "idle", WALK: "walk", RUN: "sprint" };
// Kenney 걸음은 우리 걷기·뛰기 속도보다 보폭이 짧아 발이 미끄러져 보이므로 빠르게 돌림
const GAIT_TIME_SCALE: Record<Gait, number> = { IDLE: 1, WALK: 1.6, RUN: 1.3 };
// sit 동작의 다리(75도)는 신자석 앞으로 내려가 바닥을 뚫으므로 앞으로 곧게 폄
const LEG_SEATED = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
const GESTURE_FADE_SECONDS = 0.35;
// 기본 자세에서 오른팔이 뻗은 방향(오른팔 뼈 기준)
const ARM_AXIS = new Vector3(-0.978, -0.139, 0.154).normalize();
// sit 동작의 팔(45도 아래)은 신자석과 바닥을 뚫으므로 무릎 위에 올림
const ARM_SEATED = {
  right: new Quaternion().setFromUnitVectors(
    ARM_AXIS,
    new Vector3(-0.6, -0.35, 0.7).normalize(),
  ),
  left: new Quaternion().setFromUnitVectors(
    new Vector3(-ARM_AXIS.x, ARM_AXIS.y, ARM_AXIS.z),
    new Vector3(0.6, -0.35, 0.7).normalize(),
  ),
};
// 시연하는 동안 왼팔이 카메라 쪽으로 뻗어 화면을 가리지 않게 몸 옆으로 내림. 앉았을 때는 신자석에 닿지 않게 더 옆으로
const LEFT_ARM_LOWERED = {
  standing: new Quaternion().setFromUnitVectors(
    new Vector3(-ARM_AXIS.x, ARM_AXIS.y, ARM_AXIS.z),
    new Vector3(0.42, -0.88, -0.22).normalize(),
  ),
  seated: new Quaternion().setFromUnitVectors(
    new Vector3(-ARM_AXIS.x, ARM_AXIS.y, ARM_AXIS.z),
    new Vector3(0.85, -0.35, -0.4).normalize(),
  ),
};
const ELBOW_LOCAL = ARM_AXIS.clone().multiplyScalar(UPPER_ARM / CHARACTER_SCALE);
const HAND_WIDTH = 0.12;

const yawOf = (facing: Vec2) => Math.atan2(facing.x, facing.z);
const smoothstep = (t: number) => t * t * (3 - 2 * t);

// -PI~PI 경계를 넘을 때 반대쪽으로 크게 도는 것을 막음
function shortestTurn(from: number, to: number): number {
  const turn = (to - from) % (Math.PI * 2);
  if (turn > Math.PI) return turn - Math.PI * 2;
  if (turn < -Math.PI) return turn + Math.PI * 2;
  return turn;
}

const HEAD_SPOT = /^(FOREHEAD|LIPS)/;

function skinnedMeshesOf(root: Object3D): SkinnedMesh[] {
  const found: SkinnedMesh[] = [];
  root.traverse((node) => {
    if ((node as SkinnedMesh).isSkinnedMesh) found.push(node as SkinnedMesh);
  });
  return found;
}

function boneName(mesh: SkinnedMesh, vertex: number): string {
  const index = mesh.geometry.attributes.skinIndex;
  const weight = mesh.geometry.attributes.skinWeight;
  let best = 0;
  for (let k = 1; k < 4; k++) if (weight.getComponent(vertex, k) > weight.getComponent(vertex, best)) best = k;
  return mesh.skeleton.bones[index.getComponent(vertex, best)]?.name ?? "";
}

// 같은 모델·덧옷이면 겉면이 같으므로 한 번만 잼
const landmarkCache = new Map<string, Record<BodySpot, Vec3>>();
const frontRay = new Raycaster();
const rayOrigin = new Vector3();
const rayDirection = new Vector3(0, 0, -1);

// 기본 자세의 팔은 옆으로 뻗어 있으므로 팔 면에 맞은 것은 건너뜀
function measureLandmarks(root: Object3D, foreheadY: number): Record<BodySpot, Vec3> {
  root.updateMatrixWorld(true);
  return touchLandmarks((x, y) => {
    rayOrigin.set(x, y, 3);
    frontRay.set(rayOrigin, rayDirection);
    for (const hit of frontRay.intersectObject(root, true)) {
      const mesh = hit.object as SkinnedMesh;
      if (mesh.isSkinnedMesh && hit.face && boneName(mesh, hit.face.a).startsWith("arm-")) continue;
      return hit.point.z;
    }
    return null;
  }, foreheadY);
}

// Kenney 손 덩어리(오른팔 끝 쪽)에서 가장 많이 쓰는 색. 덧붙인 손과 아래팔을 같은 색으로 칠함
function handColorOf(root: Object3D, shoulder: Vector3): number {
  const tips: Array<{ distance: number; color: number }> = [];
  const position = new Vector3();
  for (const mesh of skinnedMeshesOf(root)) {
    const material = mesh.material as MeshStandardMaterial;
    const image = material.map?.image as HTMLCanvasElement | undefined;
    const context = image?.getContext?.("2d");
    const uv = mesh.geometry.attributes.uv;
    if (!image || !context || !uv) continue;
    const pixels = context.getImageData(0, 0, image.width, image.height).data;
    const positions = mesh.geometry.attributes.position;
    for (let vertex = 0; vertex < positions.count; vertex++) {
      if (boneName(mesh, vertex) !== "arm-right") continue;
      const x = Math.min(image.width - 1, Math.floor(uv.getX(vertex) * image.width));
      const y = Math.min(image.height - 1, Math.floor(uv.getY(vertex) * image.height));
      const at = (y * image.width + x) * 4;
      tips.push({
        distance: position.fromBufferAttribute(positions, vertex).distanceTo(shoulder),
        color: (pixels[at] << 16) | (pixels[at + 1] << 8) | pixels[at + 2],
      });
    }
  }
  const farthest = Math.max(...tips.map((tip) => tip.distance));
  const counts = new Map<number, number>();
  for (const tip of tips) {
    if (tip.distance > farthest * 0.85) counts.set(tip.color, (counts.get(tip.color) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0xf7cfae;
}

const work = {
  inverse: new Matrix4(),
  groupTurn: new Quaternion(),
  torsoTurn: new Quaternion(),
  parentTurn: new Quaternion(),
  turn: new Quaternion(),
  from: new Vector3(),
  to: new Vector3(),
  target: new Vector3(),
  shoulder: new Vector3(),
  pole: new Vector3(),
  elbow: new Vector3(),
  aim: new Vector3(),
  reach: new Vector3(),
  fingertip: new Vector3(),
  up: new Vector3(0, 1, 0),
  forward: new Vector3(),
  side: new Vector3(),
  basis: new Matrix4(),
};
const toVec3 = (v: Vector3): Vec3 => [v.x, v.y, v.z];

export function createCharacterView(library: ModelLibrary, look: Look): CharacterView {
  const group = new Group();
  const clone = library.cloneCharacter(look.model, look.tint);
  const root = clone.root;
  root.scale.setScalar(CHARACTER_SCALE);
  const body = new Group();
  body.add(root);
  group.add(body);

  const bone = (name: string) => {
    const found = root.getObjectByName(name);
    if (!found) throw new Error(`${look.model}에 ${name} 뼈가 없음`);
    return found;
  };
  const torso = bone("torso");
  const head = bone("head");
  const rightArm = bone("arm-right");
  const leftArm = bone("arm-left");
  const legs = [bone("leg-left"), bone("leg-right")];

  const vestment = look.vestment ? wearVestment(torso, look.vestment) : null;

  // 짚는 곳을 그 부위 뼈에 묶어 두면 숨쉬기·고개 돌림·앉기를 따라 움직임
  const landmarkKey = `${look.model}|${look.vestment ?? ""}`;
  let landmarks = landmarkCache.get(landmarkKey);
  if (!landmarks) {
    landmarks = measureLandmarks(group, CHARACTER_FOREHEAD[look.model] * CHARACTER_SCALE);
    landmarkCache.set(landmarkKey, landmarks);
  }
  group.updateMatrixWorld(true);
  const spots = new Map<BodySpot, { bone: Object3D; offset: Vector3 }>();
  for (const [spot, point] of Object.entries(landmarks) as Array<[BodySpot, Vec3]>) {
    const owner = HEAD_SPOT.test(spot) ? head : torso;
    spots.set(spot, { bone: owner, offset: owner.worldToLocal(new Vector3(...point)) });
  }

  const skin = handColorOf(root, rightArm.getWorldPosition(new Vector3()).divideScalar(CHARACTER_SCALE));
  const skinMaterial = new MeshStandardMaterial({ color: skin, roughness: 1, metalness: 0 });
  const forearmGeometry = new CylinderGeometry(WRIST_RADIUS, FOREARM_RADIUS, 1, 8);
  forearmGeometry.translate(0, 0.5, 0);
  const handGeometry = new RoundedBoxGeometry(
    HAND_WIDTH,
    HAND_LENGTH,
    HAND_HALF_DEPTH * 2,
    2,
    0.032,
  );
  const forearm = new Mesh(forearmGeometry, skinMaterial);
  const hand = new Mesh(handGeometry, skinMaterial);
  forearm.visible = false;
  hand.visible = false;
  group.add(forearm, hand);
  castShadows(body);
  forearm.castShadow = true;
  hand.castShadow = true;

  const shadowGeometry = new CircleGeometry(BODY_RADIUS, 20);
  shadowGeometry.rotateX(-Math.PI / 2);
  const shadowMaterial = new MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
  });
  const shadow = new Mesh(shadowGeometry, shadowMaterial);
  shadow.position.y = 0.01;
  group.add(shadow);

  const mixer = new AnimationMixer(root);
  const actionOf = (name: string): AnimationAction => {
    const clip = AnimationClip.findByName(clone.clips, name);
    if (!clip) throw new Error(`${look.model}에 ${name} 동작이 없음`);
    const action = mixer.clipAction(clip);
    action.play();
    action.setEffectiveWeight(0);
    return action;
  };
  const gaitActions: Record<Gait, AnimationAction> = {
    IDLE: actionOf(GAIT_CLIP.IDLE),
    WALK: actionOf(GAIT_CLIP.WALK),
    RUN: actionOf(GAIT_CLIP.RUN),
  };
  for (const gait of Object.keys(gaitActions) as Gait[]) {
    gaitActions[gait].setEffectiveTimeScale(GAIT_TIME_SCALE[gait]);
  }
  const sitAction = actionOf("sit");
  const gaitWeight: Record<Gait, number> = { IDLE: 1, WALK: 0, RUN: 0 };

  let targetYaw = 0;
  let gait: Gait = "IDLE";
  let sitAmount = 0;
  let gesture: GestureMotion | null = null;
  let gestureWeight = 0;
  let reading: { hand: Vec3; spot: Vec3; weight: number } | null = null;

  const spotPoint = (spot: BodySpot, out: Vector3) => {
    const { bone: owner, offset } = spots.get(spot)!;
    return owner.localToWorld(out.copy(offset));
  };

  const reachWithHand = () => {
    const { inverse, groupTurn, torsoTurn, parentTurn, turn } = work;
    group.updateMatrixWorld(true);
    inverse.copy(group.matrixWorld).invert();
    group.getWorldQuaternion(groupTurn).invert();

    const motion = gesture ? handAt(gesture.kind, gesture.seconds) : null;
    spotPoint(motion?.from ?? "REST", work.from);
    spotPoint(motion?.to ?? "REST", work.to);
    const blend = smoothstep(Math.min(1, Math.max(0, motion?.blend ?? 0)));
    const target = work.target.lerpVectors(work.from, work.to, blend);
    const targetWorld = toVec3(target);
    target.applyMatrix4(inverse);

    const shoulder = rightArm.getWorldPosition(work.shoulder).applyMatrix4(inverse);
    torsoTurn.copy(groupTurn).multiply(torso.getWorldQuaternion(turn));
    const pole = work.pole.set(...ELBOW_POLE).applyQuaternion(torsoTurn);
    const solved = solveArm(toVec3(shoulder), toVec3(target), toVec3(pole));

    // 팔 뼈의 부모(몸통) 기준으로 위팔이 팔꿈치를 향하게 돌린 뒤 걷기 동작 자세와 섞음
    const aim = work.aim.set(...solved.elbow).sub(shoulder).normalize();
    parentTurn.copy(torsoTurn).invert();
    aim.applyQuaternion(parentTurn);
    rightArm.quaternion.slerp(turn.setFromUnitVectors(ARM_AXIS, aim), gestureWeight);
    rightArm.updateMatrixWorld(true);

    const elbow = rightArm.localToWorld(work.elbow.copy(ELBOW_LOCAL)).applyMatrix4(inverse);
    const direction = work.reach.set(...solved.hand).sub(work.aim.set(...solved.elbow)).normalize();
    forearm.position.copy(elbow);
    forearm.quaternion.setFromUnitVectors(work.up, direction);
    forearm.scale.set(gestureWeight, FOREARM * gestureWeight, gestureWeight);
    hand.position.copy(elbow).addScaledVector(direction, (FOREARM + HAND_LENGTH / 2) * gestureWeight);
    // 손가락은 아래팔 방향, 손바닥은 몸 쪽
    const forward = work.forward.set(0, 0, 1).applyQuaternion(torsoTurn);
    forward.addScaledVector(direction, -forward.dot(direction)).normalize();
    const side = work.side.crossVectors(direction, forward);
    hand.quaternion.setFromRotationMatrix(work.basis.makeBasis(side, direction, forward));
    hand.scale.setScalar(gestureWeight);
    forearm.visible = true;
    hand.visible = true;

    const fingertip = work.fingertip
      .copy(elbow)
      .addScaledVector(direction, (FOREARM + HAND_LENGTH) * gestureWeight)
      .applyMatrix4(group.matrixWorld);
    reading = {
      hand: toVec3(fingertip),
      spot: targetWorld,
      weight: gestureWeight,
    };
  };

  return {
    group,
    setPose: (position, facing, nextGait, sit, nextGesture) => {
      group.position.set(position.x, 0, position.z);
      targetYaw = yawOf(facing);
      gait = nextGait;
      sitAmount = smoothstep(Math.min(1, Math.max(0, sit)));
      gesture = nextGesture;
    },
    snapPose: (position, facing) => {
      group.position.set(position.x, 0, position.z);
      targetYaw = yawOf(facing);
      group.rotation.y = targetYaw;
      gait = "IDLE";
    },
    animate: (deltaSeconds) => {
      const turnBlend = 1 - Math.exp(-TURN_SHARPNESS * deltaSeconds);
      group.rotation.y += shortestTurn(group.rotation.y, targetYaw) * turnBlend;

      const gaitBlend = 1 - Math.exp(-GAIT_SHARPNESS * deltaSeconds);
      for (const each of Object.keys(gaitWeight) as Gait[]) {
        gaitWeight[each] += ((each === gait ? 1 : 0) - gaitWeight[each]) * gaitBlend;
        gaitActions[each].setEffectiveWeight(gaitWeight[each] * (1 - sitAmount));
      }
      sitAction.setEffectiveWeight(sitAmount);
      mixer.update(deltaSeconds);
      for (const leg of legs) leg.quaternion.slerp(LEG_SEATED, sitAmount);
      rightArm.quaternion.slerp(ARM_SEATED.right, sitAmount);
      leftArm.quaternion.slerp(ARM_SEATED.left, sitAmount);
      body.position.y = SIT_LIFT * sitAmount;

      const fade = deltaSeconds / GESTURE_FADE_SECONDS;
      gestureWeight = Math.min(1, Math.max(0, gestureWeight + (gesture ? fade : -fade)));
      const lowered = work.turn.slerpQuaternions(LEFT_ARM_LOWERED.standing, LEFT_ARM_LOWERED.seated, sitAmount);
      leftArm.quaternion.slerp(lowered, gestureWeight);
      if (gestureWeight > 0) {
        reachWithHand();
      } else {
        forearm.visible = false;
        hand.visible = false;
        reading = null;
      }
    },
    handReach: () => reading,
    dispose: () => {
      group.removeFromParent();
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
      vestment?.dispose();
      clone.dispose();
      forearmGeometry.dispose();
      handGeometry.dispose();
      skinMaterial.dispose();
      shadowGeometry.dispose();
      shadowMaterial.dispose();
    },
  };
}
