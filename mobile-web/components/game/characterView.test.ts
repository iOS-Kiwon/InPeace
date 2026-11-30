import { writeFileSync } from "node:fs";
import { Color, DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3, type BufferAttribute, type SkinnedMesh } from "three";
import { describe, expect, it, vi } from "vitest";
import { CONGREGATION_LOOKS, PLAYER_LOOK, PRIEST_LOOK, READER_LOOK, lookOf, type Look } from "@/game/art/looks";
import { TOY_COLORS, type ToyColor } from "@/game/art/toyPalette";
import { TOUCH_SPOTS } from "@/game/bodyScale";
import { TOY_BODY, type Ellipsoid } from "@/game/art/toyBody";
import { startMass, stepMass } from "@/game/massDirector";
import { actorPoses, gestureCameraOf, pewStandSpot } from "@/game/massStaging";
import { WORLD } from "@/game/worldMap";
import { GESTURE_KEYFRAMES, type BodySpot, type GestureKind } from "@/game/massScript";
import { createCharacterView, type CharacterView } from "./characterView";
import { createPlaceView } from "./placeView";
import { BONE_NAMES } from "./toyCharacter";

// 곧은 팔은 몸을 정확히 짚지 않고 그 부위 쪽으로 손을 가져가는 시늉을 함. 그린 몸에서 직접 확인함
// 짚는 곳 좌표 계산(bodyScale)을 쓰지 않고, 그린 몸의 눈·입·몸통 정점에서 뽑은 기준과 손 뼈 자리를 봄
// 시연 카메라가 거의 정면이므로 "그 부위 쪽"은 정면에서 본 자리(x, y)와 몸 앞쪽(+z)으로 판정함

type Row = {
  role: string;
  sit: number;
  kind: GestureKind;
  spot: BodySpot;
  hand: [number, number, number];
  gap: number;
  eyes: [number, number];
  place: string;
  depth: string;
};

const ROLES: Array<[string, Look]> = [
  ["player", PLAYER_LOOK],
  ["priest", PRIEST_LOOK],
  ["reader", READER_LOOK],
  ...CONGREGATION_LOOKS.map((look, i): [string, Look] => [`congregation-${i}`, look]),
];
const ARM_BONES = new Set(BONE_NAMES.map((name, i) => [name, i] as const).filter(([name]) => /^(arm|hand)/.test(name)).map(([, i]) => i));
const ARM_BONE = BONE_NAMES.indexOf("armR");
const HAND_BONE = BONE_NAMES.indexOf("handR");
const HEAD_BONE = BONE_NAMES.indexOf("head");
const TORSO_BONE = BONE_NAMES.indexOf("torso");
const touch = new Set<BodySpot>(TOUCH_SPOTS);
const FPS = 60;
// 손 공 겉면과 머리·몸통 겉면 사이 최대 거리. 주 판정은 정면에서 본 자리이고 이것은 손이 몸에서 떨어져 떠 보이지 않는지만 봄
// 성호의 이마는 분명히 닿아 보여야 하므로 가장 가깝게
const SIGN_FOREHEAD_GAP = 0.04;
// 얼굴은 손 하나 너비 안이면 얼굴에 댄 것으로 보임
const FACE_GAP = 2 * TOY_BODY.hand.radius;
// 곧은 팔은 가슴과 같은 쪽 어깨 바로 앞까지 굽혀 오지 못해 손이 앞으로 나옴. 몸통 반폭 안이면 정면·옆에서 몸 앞에 든 손으로 보임
const TORSO_GAP = TOY_BODY.torso.radius[0];
// 팔·손이 머리·몸통 겉면 안으로 들어가도 되는 깊이
const SINK_LIMIT = 0.03;
// 팔은 몸통 속 어깨에서 나와 둥근 배 옆면을 따라 내려오므로 쉬는 자세에서도 몸통에 묻힌 데가 있음
// 몸통은 팔 축의 같은 자리가 쉬는 자세(선 채 가만히)보다 이만큼 넘게 더 묻히면 뚫은 것. 머리·엉덩이·손 공은 SINK_LIMIT로 봄
const REST_SINK_MARGIN = 0.01;
const ARM_SAMPLES = 40;
// 짚는 단계의 손 가운데가 이보다 앞(+z)이어야 몸 앞
const FRONT_MIN = 0.1;
// 한 프레임(1/60초)에 손이 옮겨 가는 최대 거리
const STEP_LIMIT = 0.09;
// 한 눈이 이만큼 넘게 가려지면 가린 것
const EYE_COVERED = 0.5;

const linear = (key: ToyColor) => new Color(TOY_COLORS[key]);

function meshOf(view: CharacterView): SkinnedMesh {
  let found: SkinnedMesh | null = null;
  view.group.traverse((node) => {
    if ((node as SkinnedMesh).isSkinnedMesh) found = node as SkinnedMesh;
  });
  if (!found) throw new Error("사람 메시 없음");
  return found;
}

function isColor(mesh: SkinnedMesh, vertex: number, key: ToyColor): boolean {
  const color = mesh.geometry.getAttribute("color") as BufferAttribute;
  const { r, g, b } = linear(key);
  return Math.abs(color.getX(vertex) - r) + Math.abs(color.getY(vertex) - g) + Math.abs(color.getZ(vertex) - b) < 1e-4;
}

function boneOf(mesh: SkinnedMesh, vertex: number): number {
  return (mesh.geometry.getAttribute("skinIndex") as BufferAttribute).getX(vertex);
}

function hold(frames: Array<{ at: number; spot: BodySpot }>, f: number): number {
  const next = frames[f + 1];
  return next && next.spot === frames[f].spot ? (frames[f].at + next.at) / 2 : frames[f].at + 1e-4;
}

// 타원체 겉면에서 잰 대략의 거리. 안쪽이면 음수. 반지름을 g만큼 부풀린 겉면에 점이 오는 g
function signedDistance(point: Vector3, { center, radius }: Ellipsoid): number {
  const inside = (g: number) =>
    ((point.x - center[0]) / (radius[0] + g)) ** 2 + ((point.y - center[1]) / (radius[1] + g)) ** 2 + ((point.z - center[2]) / (radius[2] + g)) ** 2 < 1;
  let [low, high] = [-Math.min(...radius), 2];
  for (let i = 0; i < 40; i++) {
    const middle = (low + high) / 2;
    if (inside(middle)) high = middle;
    else low = middle;
  }
  return (low + high) / 2;
}

// 그린 몸에서 뽑은 기준. 몸 뼈 기준 좌표(앞 +z, 캐릭터 왼쪽 +x)
type Marks = {
  eyeY: number;
  eyes: Vector3[][];
  mouth: Vector3;
  headHalf: number;
  torsoTop: number;
  torsoHalf: number;
  armRadius: number;
  handRadius: number;
};

function marksOf(view: CharacterView, mesh: SkinnedMesh, look: Look): Marks {
  view.group.updateMatrixWorld(true);
  const body = view.group.getObjectByName("body")!;
  const position = mesh.geometry.getAttribute("position");
  const local = (k: number) => body.worldToLocal(mesh.getVertexPosition(k, new Vector3()).applyMatrix4(mesh.matrixWorld));
  const eyes: Vector3[][] = [[], []];
  const mouth: Vector3[] = [];
  const head: Vector3[] = [];
  const torso: Vector3[] = [];
  const hand: Vector3[] = [];
  const arm: Vector3[] = [];
  for (let k = 0; k < position.count; k++) {
    const bone = boneOf(mesh, k);
    if (bone === HEAD_BONE && isColor(mesh, k, "eye")) eyes[position.getX(k) > 0 ? 0 : 1].push(local(k));
    if (bone === HEAD_BONE && isColor(mesh, k, "mouth")) mouth.push(local(k));
    if (bone === HEAD_BONE && isColor(mesh, k, "skin")) head.push(local(k));
    if (bone === TORSO_BONE && isColor(mesh, k, look.shirt)) torso.push(local(k));
    if (bone === HAND_BONE) hand.push(local(k));
    if (bone === ARM_BONE) arm.push(local(k));
  }
  const mean = (points: Vector3[]) => points.reduce((sum, each) => sum.add(each), new Vector3()).divideScalar(points.length);
  const torsoTop = Math.max(...torso.map((each) => each.y));
  const handCenter = body.worldToLocal(view.group.getObjectByName("handR")!.getWorldPosition(new Vector3()));
  const armBone = view.group.getObjectByName("armR")!;
  const shoulder = body.worldToLocal(armBone.getWorldPosition(new Vector3()));
  const axis = handCenter.clone().sub(shoulder).normalize();
  const fromAxis = (each: Vector3) => {
    const offset = each.clone().sub(shoulder);
    return offset.sub(axis.clone().multiplyScalar(offset.dot(axis))).length();
  };
  return {
    eyeY: mean([...eyes[0], ...eyes[1]]).y,
    eyes,
    mouth: mean(mouth),
    headHalf: Math.max(...head.map((each) => Math.abs(each.x))),
    torsoTop,
    torsoHalf: Math.max(...torso.filter((each) => each.y > torsoTop - 0.25).map((each) => Math.abs(each.x))),
    armRadius: Math.max(...arm.map(fromAxis)),
    handRadius: Math.max(...hand.map((each) => each.distanceTo(handCenter))),
  };
}

// 정면에서 본 손 자리 p(몸 뼈 기준)가 그 부위 쪽인지
function placeProblem(spot: BodySpot, p: Vector3, marks: Marks): string | null {
  const side = marks.torsoHalf * 0.35;
  if (spot.startsWith("FOREHEAD")) {
    if (p.y <= marks.eyeY + 0.03) return "눈보다 위가 아님";
    if (Math.abs(p.x) >= marks.headHalf * 0.55) return "이마 앞이 아님(머리 옆)";
  } else if (spot.startsWith("LIPS")) {
    if (Math.hypot(p.x - marks.mouth.x, p.y - marks.mouth.y) > 0.06) return "입 앞이 아님";
  } else if (spot.startsWith("CHEST")) {
    if (Math.abs(p.x) >= side) return "가슴 가운데 앞이 아님";
    if (p.y > marks.torsoTop - 0.06 || p.y < marks.torsoTop - 0.28) return "가슴 높이가 아님";
  } else {
    const wanted = spot === "LEFT_SHOULDER" ? 1 : -1;
    if (p.x * wanted <= side) return "그쪽 어깨 앞이 아님";
    if (p.y < marks.torsoTop - 0.14) return "어깨 높이가 아님";
  }
  return null;
}

// 정면에서 본 그 부위 기준점. 단계마다 손이 자기 부위에 가장 가까운지 볼 때 씀
function anchorOf(spot: BodySpot, marks: Marks): [number, number] {
  if (spot.startsWith("FOREHEAD")) return [0, marks.eyeY + 0.09];
  if (spot.startsWith("LIPS")) return [marks.mouth.x, marks.mouth.y];
  if (spot.startsWith("CHEST")) return [0, marks.torsoTop - 0.16];
  return [marks.torsoHalf * 0.75 * (spot === "LEFT_SHOULDER" ? 1 : -1), marks.torsoTop - 0.07];
}

const partOf = (spot: BodySpot) => (spot.startsWith("FOREHEAD") ? "FOREHEAD" : spot.startsWith("LIPS") ? "LIPS" : spot.startsWith("CHEST") ? "CHEST" : spot);

type Judged = { rows: Row[]; sinks: string[]; jumps: string[]; closest: string[] };

function judge(role: string, look: Look, sit: number): Judged {
  const rows: Row[] = [];
  const sinks: string[] = [];
  const jumps: string[] = [];
  const closest: string[] = [];
  const view = createCharacterView(look);
  const mesh = meshOf(view);
  const ray = new Raycaster();
  const facing = { x: 0, z: 1 };
  view.snapPose({ x: 0, z: 0 }, facing);
  view.setPose({ x: 0, z: 0 }, facing, "IDLE", sit, null);
  view.animate(1 / FPS);
  const marks = marksOf(view, mesh, look);
  const body = view.group.getObjectByName("body")!;
  const headBone = view.group.getObjectByName("head")!;
  const handBone = view.group.getObjectByName("handR")!;
  const local = (object: { getWorldPosition: (v: Vector3) => Vector3 }) => body.worldToLocal(object.getWorldPosition(new Vector3()));
  const headNow = (): Ellipsoid => {
    const lift = headBone.position.y - TOY_BODY.neck[1];
    const { center, radius } = TOY_BODY.head;
    return { center: [center[0], center[1] + lift, center[2]], radius };
  };
  // 팔 축 위 점마다 몸통에 묻힌 깊이. 0은 어깨, ARM_SAMPLES는 손 가운데
  const torsoDepths = (side: string): number[] => {
    view.group.updateMatrixWorld(true);
    const shoulder = local(view.group.getObjectByName(`arm${side}`)!);
    const hand = local(view.group.getObjectByName(`hand${side}`)!);
    return Array.from({ length: ARM_SAMPLES + 1 }, (_, i) => marks.armRadius - signedDistance(shoulder.clone().lerp(hand, i / ARM_SAMPLES), TOY_BODY.torso));
  };
  for (let i = 0; i < FPS; i++) {
    view.setPose({ x: 0, z: 0 }, facing, "IDLE", 0, null);
    view.animate(1 / FPS);
  }
  const rest = { R: torsoDepths("R"), L: torsoDepths("L") };
  // 양팔 막대 축과 손 공이 머리·엉덩이에 묻힌 깊이, 몸통에 쉬는 자세보다 더 묻힌 깊이 중 한도를 가장 많이 넘은 곳
  const deepest = (): { depth: number; where: string } => {
    view.group.updateMatrixWorld(true);
    let worst = { depth: -Infinity, where: "" };
    const note = (over: number, where: string) => {
      if (over > worst.depth) worst = { depth: over, where };
    };
    for (const side of ["R", "L"] as const) {
      const shoulder = local(view.group.getObjectByName(`arm${side}`)!);
      const hand = local(view.group.getObjectByName(`hand${side}`)!);
      const torso = torsoDepths(side);
      for (let i = 0; i <= ARM_SAMPLES; i++) {
        const at = shoulder.clone().lerp(hand, i / ARM_SAMPLES);
        note(marks.armRadius - signedDistance(at, headNow()) - SINK_LIMIT, `arm${side}->head`);
        note(marks.armRadius - signedDistance(at, TOY_BODY.hips) - SINK_LIMIT, `arm${side}->hips`);
        note(torso[i] - Math.max(SINK_LIMIT, rest[side][i] + REST_SINK_MARGIN), `arm${side}->torso`);
      }
      for (const [name, shape] of [["head", headNow()], ["torso", TOY_BODY.torso], ["hips", TOY_BODY.hips]] as const) {
        note(marks.handRadius - signedDistance(hand, shape) - SINK_LIMIT, `hand${side}->${name}`);
      }
    }
    return worst;
  };
  // 손 공 겉면에서 머리·몸통 겉면까지 거리
  const gapOf = (hand: Vector3): number =>
    Math.min(signedDistance(hand, headNow()), signedDistance(hand, TOY_BODY.torso)) - marks.handRadius;
  // 눈 정점마다 앞(+z)에서 눈으로 쏜 광선이 처음 맞는 것이 팔·손인 비율
  const eyeCover = (): [number, number] => {
    view.group.updateMatrixWorld(true);
    const back = new Vector3(0, 0, -1).transformDirection(body.matrixWorld);
    return marks.eyes.map((eye) => {
      let covered = 0;
      for (const each of eye) {
        const world = body.localToWorld(each.clone().add(new Vector3(0, 0, 0.6)));
        ray.set(world, back);
        const first = ray.intersectObject(mesh, false)[0];
        if (first && ARM_BONES.has(boneOf(mesh, first.face!.a))) covered++;
      }
      return covered / eye.length;
    }) as [number, number];
  };

  // 가만히·걷기·뛰기를 흘리며 묻힘을 봄. 걸음 몇 번이 다 지나가도록 2초
  for (const gait of ["IDLE", "WALK", "RUN"] as const) {
    for (let f = 0; f < FPS * 3; f++) {
      view.setPose({ x: 0, z: 0 }, facing, gait, sit, null);
      view.animate(1 / FPS);
      if (f < FPS || f % 2 === 1) continue;
      const worst = deepest();
      if (worst.depth > 0) sinks.push(`${role} sit=${sit} ${gait} t=${(f / FPS).toFixed(2)} ${worst.where} 한도보다 ${worst.depth.toFixed(3)}`);
    }
  }

  for (const kind of Object.keys(GESTURE_KEYFRAMES) as GestureKind[]) {
    for (let i = 0; i < FPS; i++) {
      view.setPose({ x: 0, z: 0 }, facing, "IDLE", sit, { kind, seconds: -1 });
      view.animate(1 / FPS);
    }
    const frames = GESTURE_KEYFRAMES[kind];
    // 동작 전체를 1/60초씩 흘리며 묻힘과 손 튐을 봄
    const end = frames[frames.length - 1].at + 0.3;
    let last: Vector3 | null = null;
    for (let f = 0; f <= end * FPS; f++) {
      view.setPose({ x: 0, z: 0 }, facing, "IDLE", sit, { kind, seconds: f / FPS });
      view.animate(1 / FPS);
      view.group.updateMatrixWorld(true);
      const hand = local(handBone);
      if (last && hand.distanceTo(last) > STEP_LIMIT) jumps.push(`${role} sit=${sit} ${kind} t=${(f / FPS).toFixed(2)} ${hand.distanceTo(last).toFixed(3)}`);
      last = hand;
      if (f % 2 === 0) {
        const worst = deepest();
        if (worst.depth > 0) sinks.push(`${role} sit=${sit} ${kind} t=${(f / FPS).toFixed(2)} ${worst.where} 한도보다 ${worst.depth.toFixed(3)}`);
      }
    }
    const held: Array<{ spot: BodySpot; hand: Vector3 }> = [];
    frames.forEach((frame, f) => {
      if (!touch.has(frame.spot)) return;
      view.setPose({ x: 0, z: 0 }, facing, "IDLE", sit, { kind, seconds: hold(frames, f) });
      view.animate(1 / FPS);
      view.group.updateMatrixWorld(true);
      const hand = local(handBone);
      const gap = gapOf(hand);
      const part = partOf(frame.spot);
      const onFace = part === "FOREHEAD" || part === "LIPS";
      const limit = frame.spot === "FOREHEAD" ? SIGN_FOREHEAD_GAP : onFace ? FACE_GAP : TORSO_GAP;
      const eyes = onFace ? eyeCover() : ([0, 0] as [number, number]);
      const place = placeProblem(frame.spot, hand, marks) ?? "";
      const depth = hand.z < FRONT_MIN ? "몸 앞이 아님" : gap > limit ? `손이 ${(gap * 100).toFixed(1)}cm 떠 있음` : "";
      held.push({ spot: frame.spot, hand });
      rows.push({
        role,
        sit,
        kind,
        spot: frame.spot,
        hand: [+hand.x.toFixed(3), +hand.y.toFixed(3), +hand.z.toFixed(3)],
        gap: +gap.toFixed(3),
        eyes: [+eyes[0].toFixed(2), +eyes[1].toFixed(2)],
        place,
        depth,
      });
    });
    // 단계마다 손이 다른 부위 단계 때보다 자기 부위에 더 가까움(정면에서 본 거리)
    for (const each of held) {
      const anchor = anchorOf(each.spot, marks);
      const distance = (p: Vector3) => Math.hypot(p.x - anchor[0], p.y - anchor[1]);
      const mine = distance(each.hand);
      for (const other of held) {
        if (partOf(other.spot) === partOf(each.spot)) continue;
        if (distance(other.hand) <= mine) closest.push(`${role} sit=${sit} ${kind} ${each.spot}: ${other.spot} 때가 더 가까움`);
      }
    }
    // 작은 십자는 세로 획 위가 아래보다 높고, 가로 획은 캐릭터 왼쪽(+x)에서 오른쪽으로
    for (const part of ["FOREHEAD", "LIPS", "CHEST"] as const) {
      const at = (end: string) => held.find((each) => each.spot === `${part}_${end}`)?.hand;
      const [up, down, left, right] = [at("UP"), at("DOWN"), at("LEFT"), at("RIGHT")];
      if (!up || !down || !left || !right) continue;
      const why = up.y <= down.y + 0.01 ? "세로 획 위아래가 바뀜" : left.x <= right.x + 0.01 ? "가로 획 좌우가 바뀜" : "";
      if (why) for (const row of rows) if (row.kind === kind && row.spot.startsWith(`${part}_`)) row.place ||= why;
    }
  }
  view.dispose();
  return { rows, sinks, jumps, closest };
}

describe("전례 동작: 곧은 팔의 손이 그 부위 쪽으로 감", () => {
  const judged = ROLES.flatMap(([role, look]) => [0, 1].map((sit) => judge(role, look, sit)));
  const rows = judged.flatMap((each) => each.rows);
  if (process.env.JUDGE_REPORT) writeFileSync(process.env.JUDGE_REPORT, JSON.stringify(judged));

  it("주 판정: 모든 역할 x 앉음·섬 x 동작 x 단계에서 정면에서 본 손이 그 부위 자리(이마는 눈 위 얼굴, 입, 가슴 가운데, 그쪽 어깨)에 옴", () => {
    const failed = rows.filter((row) => row.place !== "");
    expect(failed, JSON.stringify(failed.slice(0, 5))).toEqual([]);
    expect(rows.length).toBe(ROLES.length * 2 * Object.values(GESTURE_KEYFRAMES).flat().filter((frame) => touch.has(frame.spot)).length);
  });

  it("짚는 단계의 손이 몸 앞에 있고, 성호 이마 4cm, 얼굴 손 너비, 몸통 반폭보다 더 떨어져 뜨지 않음", () => {
    const failed = rows.filter((row) => row.depth !== "");
    expect(failed, JSON.stringify(failed.slice(0, 5))).toEqual([]);
  });

  it("이마 단계에 두 눈을 다 가리지 않음", () => {
    expect(rows.filter((row) => Math.min(...row.eyes) >= EYE_COVERED)).toEqual([]);
  });

  it("단계마다 손이 다른 부위 단계 때보다 자기 부위에 더 가까움", () => {
    expect(judged.flatMap((each) => each.closest).slice(0, 5)).toEqual([]);
  });

  it("가만히·걷기·뛰기와 동작 내내 양팔과 손이 머리·엉덩이에 3cm, 몸통에 쉬는 자세보다 1cm 넘게 묻히지 않음", () => {
    expect(judged.flatMap((each) => each.sinks).slice(0, 5)).toEqual([]);
  });

  it("단계 사이에 손이 튀지 않고 이어서 움직임", () => {
    expect(judged.flatMap((each) => each.jumps).slice(0, 5)).toEqual([]);
  });
});

describe("시연 카메라에서 짚는 손이 보임", () => {
  it("모든 사용자 자리 x 모든 짚는 단계에서 카메라 눈에서 손으로 쏜 광선이 처음 맞는 것이 내 손. 신자석·벽과 다른 신자까지 넣어 봄", () => {
    const church = WORLD.CHURCH;
    const place = createPlaceView(church);
    const hidden: string[] = [];
    const ray = new Raycaster();
    const seats = church.seats.filter((each) => each.occupant === "PLAYER");
    for (const kind of Object.keys(GESTURE_KEYFRAMES) as GestureKind[]) {
      let state = startMass();
      while (state.gesture?.kind !== kind) state = stepMass(state, 1 / 30).state;
      const crowd = actorPoses(church, state).map((pose) => {
        const view = createCharacterView(lookOf(pose.role, pose.id));
        view.snapPose(pose.position, pose.facing);
        return { pose, view };
      });
      const players = seats.map((seat) => {
        const view = createCharacterView(PLAYER_LOOK);
        view.snapPose(pewStandSpot(seat), seat.facing);
        return { seat, view, mesh: meshOf(view) };
      });
      const pose = (seconds: number) => {
        for (const { pose: each, view } of crowd) {
          view.setPose(each.position, each.facing, each.walking ? "WALK" : "IDLE", each.sit, each.walking ? null : { kind, seconds });
          view.animate(1 / FPS);
        }
        for (const { seat, view } of players) {
          view.setPose(pewStandSpot(seat), seat.facing, "IDLE", 0, { kind, seconds });
          view.animate(1 / FPS);
        }
      };
      for (let i = 0; i < FPS; i++) pose(-1);
      const frames = GESTURE_KEYFRAMES[kind];
      frames.forEach((frame, f) => {
        if (!touch.has(frame.spot)) return;
        pose(hold(frames, f));
        for (const { seat, view, mesh } of players) {
          const others = [place.group, ...crowd.map((each) => each.view.group)];
          view.group.updateMatrixWorld(true);
          for (const group of others) group.updateMatrixWorld(true);
          const camera = gestureCameraOf(seat);
          const eye = new Vector3(camera.eye.x, camera.eye.y, camera.eye.z);
          const hand = view.group.getObjectByName("handR")!.getWorldPosition(new Vector3());
          ray.set(eye, hand.clone().sub(eye).normalize());
          ray.far = eye.distanceTo(hand) + 0.2;
          const first = ray.intersectObjects([mesh, ...others], true)[0];
          if (!first || first.object !== mesh || boneOf(mesh, first.face!.a) !== HAND_BONE) {
            hidden.push(`${seat.id} ${kind} ${frame.spot} ${first?.object.name ?? ""}`);
          }
        }
      });
      for (const { view } of [...crowd, ...players]) view.dispose();
    }
    place.dispose();
    expect(hidden).toEqual([]);
  });
});

describe("어깨를 으쓱해도 옷이 몸통을 따라감", () => {
  // 바인드 자세에서 몸통 타원체 위에 있는 정점이 셔츠 몸통. 장백의·영대·조끼는 그 밖에 떠 있음
  const { torso } = TOY_BODY;
  const onTorso = (mesh: SkinnedMesh, vertex: number) => {
    const position = mesh.geometry.getAttribute("position");
    const v = (k: number) => (position.getComponent(vertex, k) - torso.center[k]) / torso.radius[k];
    return boneOf(mesh, vertex) === TORSO_BONE && Math.abs(Math.hypot(v(0), v(1), v(2)) - 1) < 0.01;
  };
  // 오른쪽 어깨 둘레를 사방에서 쏜 광선이 처음 맞는 곳. 셔츠 몸통이면 "shirt", 옷이면 "cloth"
  // 광선마다 정점을 새로 굽히면 느리므로 지금 자세를 굳힌 메시에 쏨
  function posed(mesh: SkinnedMesh): Mesh {
    const geometry = mesh.geometry.clone();
    const position = geometry.getAttribute("position");
    const point = new Vector3();
    for (let k = 0; k < position.count; k++) {
      mesh.getVertexPosition(k, point).applyMatrix4(mesh.matrixWorld);
      position.setXYZ(k, point.x, point.y, point.z);
    }
    geometry.computeBoundingSphere();
    return new Mesh(geometry, new MeshBasicMaterial({ side: DoubleSide }));
  }

  function around(view: CharacterView, mesh: SkinnedMesh): string[] {
    view.group.updateMatrixWorld(true);
    const target = posed(mesh);
    const ray = new Raycaster();
    const center = new Vector3(-0.15, 0.6, 0);
    const out: string[] = [];
    for (let a = -60; a <= 240; a += 15) {
      for (let e = -40; e <= 80; e += 15) {
        const az = (a * Math.PI) / 180;
        const el = (e * Math.PI) / 180;
        const direction = new Vector3(-Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
        ray.set(center.clone().addScaledVector(direction, 0.6), direction.negate());
        const hit = ray.intersectObject(target, false)[0];
        if (!hit || boneOf(mesh, hit.face!.a) !== TORSO_BONE) out.push("other");
        else if (onTorso(mesh, hit.face!.a)) out.push("shirt");
        else out.push("cloth");
      }
    }
    target.geometry.dispose();
    return out;
  }

  it("사제·독서자 x 앉음·섬 x 모든 동작 단계에서 쉬는 자세의 옷 자리에 셔츠 몸통이 보이지 않음", { timeout: 60000 }, () => {
    const pierced: string[] = [];
    for (const [role, look] of [["priest", PRIEST_LOOK], ["reader", READER_LOOK]] as const) {
      for (const sit of [0, 1]) {
        // 숨쉬기 위상을 0에 두고 시간을 흘리지 않아, 숨쉬기를 멈추는 동작 중 자세와 같은 숨에서 비교함
        const random = vi.spyOn(Math, "random").mockReturnValue(0);
        const view = createCharacterView(look);
        random.mockRestore();
        const mesh = meshOf(view);
        const facing = { x: 0, z: 1 };
        view.snapPose({ x: 0, z: 0 }, facing);
        view.setPose({ x: 0, z: 0 }, facing, "IDLE", sit, null);
        view.animate(0);
        const rest = around(view, mesh);
        expect(rest.filter((each) => each === "cloth").length, role).toBeGreaterThanOrEqual(8);
        for (const kind of Object.keys(GESTURE_KEYFRAMES) as GestureKind[]) {
          for (let i = 0; i < FPS; i++) {
            view.setPose({ x: 0, z: 0 }, facing, "IDLE", sit, { kind, seconds: -1 });
            view.animate(1 / FPS);
          }
          for (const frame of GESTURE_KEYFRAMES[kind]) {
            view.setPose({ x: 0, z: 0 }, facing, "IDLE", sit, { kind, seconds: frame.at });
            view.animate(1 / FPS);
            const now = around(view, mesh);
            const count = now.filter((each, i) => rest[i] === "cloth" && each === "shirt").length;
            if (count > 0) pierced.push(`${role} sit=${sit} ${kind} ${frame.spot} ${count}`);
          }
        }
        view.dispose();
      }
    }
    expect(pierced.join("\n")).toBe("");
  });
});
