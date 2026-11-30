import { writeFileSync } from "node:fs";
import { Color, DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3, type BufferAttribute, type SkinnedMesh } from "three";
import { describe, expect, it, vi } from "vitest";
import { CONGREGATION_LOOKS, PLAYER_LOOK, PRIEST_LOOK, READER_LOOK, lookOf, type Look } from "@/game/art/looks";
import { TOY_COLORS, type ToyColor } from "@/game/art/toyPalette";
import { TOUCH_SPOTS } from "@/game/bodyScale";
import { TOY_BODY } from "@/game/art/toyBody";
import { startMass, stepMass } from "@/game/massDirector";
import { actorPoses, gestureCameraOf, pewStandSpot } from "@/game/massStaging";
import { WORLD } from "@/game/worldMap";
import { GESTURE_KEYFRAMES, type BodySpot, type GestureKind } from "@/game/massScript";
import { createCharacterView, type CharacterView } from "./characterView";
import { createPlaceView } from "./placeView";
import { BONE_NAMES } from "./toyCharacter";

// 손이 짚은 곳을 그린 몸에서 직접 확인함. 짚는 곳 좌표 계산(bodyScale)을 쓰지 않고
// 손 뼈 자리에서 몸 쪽으로 쏜 광선이 처음 만나는 겉면의 색, 자리(눈·입·몸통 정점에서 뽑은 기준), 손과의 거리를 봄

type Row = {
  role: string;
  sit: number;
  kind: GestureKind;
  spot: BodySpot;
  surface: string;
  place: [number, number, number] | null;
  float: number;
  eyeCovered: boolean;
  ok: boolean;
  why: string;
};

const ROLES: Array<[string, Look]> = [
  ["player", PLAYER_LOOK],
  ["priest", PRIEST_LOOK],
  ["reader", READER_LOOK],
  ...CONGREGATION_LOOKS.map((look, i): [string, Look] => [`congregation-${i}`, look]),
];
const ARM_BONES = new Set(BONE_NAMES.map((name, i) => [name, i] as const).filter(([name]) => /Arm|hand/.test(name)).map(([, i]) => i));
const HAND_BONE = BONE_NAMES.indexOf("handR");
const HEAD_BONE = BONE_NAMES.indexOf("head");
const TORSO_BONE = BONE_NAMES.indexOf("torso");
const touch = new Set<BodySpot>(TOUCH_SPOTS);
const CLOTHES: ToyColor[] = ["white", "green", "blueDark"];
const FPS = 60;
// 손 공 겉면과 짚은 겉면 사이 허용 거리. 옷 두께와 정점 간격을 넘으면 떠 있는 것
const FLOAT_LIMIT = 0.02;
// 손 가운데가 겉면에서 손 반지름의 이만큼보다 가까우면 파묻힌 것
const SINK_LIMIT = 0.75;

const linear = (key: ToyColor) => new Color(TOY_COLORS[key]);

function meshOf(view: CharacterView): SkinnedMesh {
  let found: SkinnedMesh | null = null;
  view.group.traverse((node) => {
    if ((node as SkinnedMesh).isSkinnedMesh) found = node as SkinnedMesh;
  });
  if (!found) throw new Error("사람 메시 없음");
  return found;
}

function colorName(mesh: SkinnedMesh, vertex: number, look: Look): string {
  const color = mesh.geometry.getAttribute("color") as BufferAttribute;
  const named: Array<[string, ToyColor]> = [
    ["skin", "skin"],
    ["eye", "eye"],
    ["mouth", "mouth"],
    ["cheek", "cheek"],
    ["hair", look.hairColor],
    ["shirt", look.shirt],
    ["pants", look.pants],
    ...CLOTHES.map((key): [string, ToyColor] => [key, key]),
  ];
  for (const [name, key] of named) {
    const { r, g, b } = linear(key);
    if (Math.abs(color.getX(vertex) - r) + Math.abs(color.getY(vertex) - g) + Math.abs(color.getZ(vertex) - b) < 1e-4) {
      return name;
    }
  }
  return "unknown";
}

function boneOf(mesh: SkinnedMesh, vertex: number): number {
  return (mesh.geometry.getAttribute("skinIndex") as BufferAttribute).getX(vertex);
}

function hold(frames: Array<{ at: number; spot: BodySpot }>, f: number): number {
  const next = frames[f + 1];
  return next && next.spot === frames[f].spot ? (frames[f].at + next.at) / 2 : frames[f].at + 1e-4;
}

// 그린 몸에서 뽑은 기준. 몸 뼈 기준 좌표(선 자세, 앞 +z, 캐릭터 왼쪽 +x)
type Marks = { eyeY: number; eyeX: number; mouth: Vector3; torsoTop: number; torsoHalf: number; handRadius: number };

function marksOf(view: CharacterView, mesh: SkinnedMesh, look: Look): Marks {
  view.group.updateMatrixWorld(true);
  const body = view.group.getObjectByName("body")!;
  const position = mesh.geometry.getAttribute("position");
  const local = (k: number) => body.worldToLocal(mesh.getVertexPosition(k, new Vector3()).applyMatrix4(mesh.matrixWorld));
  const eyes: Vector3[] = [];
  const mouth: Vector3[] = [];
  const torso: Vector3[] = [];
  const hand: Vector3[] = [];
  for (let k = 0; k < position.count; k++) {
    const bone = boneOf(mesh, k);
    const name = colorName(mesh, k, look);
    if (bone === HEAD_BONE && name === "eye") eyes.push(local(k));
    if (bone === HEAD_BONE && name === "mouth") mouth.push(local(k));
    if (bone === TORSO_BONE) torso.push(local(k));
    if (bone === HAND_BONE) hand.push(local(k));
  }
  const mean = (points: Vector3[]) => points.reduce((sum, each) => sum.add(each), new Vector3()).divideScalar(points.length);
  const torsoTop = Math.max(...torso.map((each) => each.y));
  const handCenter = body.worldToLocal(view.group.getObjectByName("handR")!.getWorldPosition(new Vector3()));
  return {
    eyeY: mean(eyes).y,
    eyeX: mean(eyes.map((each) => new Vector3(Math.abs(each.x), each.y, each.z))).x,
    mouth: mean(mouth),
    torsoTop,
    torsoHalf: Math.max(...torso.filter((each) => each.y > torsoTop - 0.25).map((each) => Math.abs(each.x))),
    handRadius: mean(hand.map((each) => new Vector3(each.distanceTo(handCenter), 0, 0))).x,
  };
}

// 짚은 점 p(몸 뼈 기준)가 그 부위 자리인지
function placeProblem(spot: BodySpot, p: Vector3, marks: Marks): string | null {
  const side = marks.torsoHalf * 0.35;
  if (spot.startsWith("FOREHEAD")) {
    if (p.y <= marks.eyeY + 0.02) return "눈보다 위가 아님";
    if (Math.abs(p.x) >= marks.eyeX) return "이마 가운데가 아님(관자놀이 쪽)";
  } else if (spot.startsWith("LIPS")) {
    if (p.distanceTo(marks.mouth) > 0.06) return "입에서 멂";
  } else if (spot.startsWith("CHEST")) {
    if (Math.abs(p.x) >= side) return "가슴 가운데가 아님";
    if (p.y > marks.torsoTop - 0.06 || p.y < marks.torsoTop - 0.28) return "가슴 높이가 아님";
  } else {
    const wanted = spot === "LEFT_SHOULDER" ? 1 : -1;
    if (p.x * wanted <= side) return "그쪽 어깨가 아님";
    if (p.y < marks.torsoTop - 0.14) return "어깨 높이가 아님";
  }
  return null;
}

function judge(role: string, look: Look, sit: number): Row[] {
  const rows: Row[] = [];
  const view = createCharacterView(look);
  const mesh = meshOf(view);
  const position = mesh.geometry.getAttribute("position");
  const eyeVertices: number[] = [];
  for (let k = 0; k < position.count; k++) if (colorName(mesh, k, look) === "eye") eyeVertices.push(k);
  const ray = new Raycaster();
  const point = new Vector3();
  const forward = new Vector3();
  const origin = new Vector3();
  const facing = { x: 0, z: 1 };
  view.snapPose({ x: 0, z: 0 }, facing);
  view.animate(1 / FPS);
  const marks = marksOf(view, mesh, look);
  const centroid = (bone: number) => {
    const sum = new Vector3();
    let count = 0;
    for (let k = 0; k < position.count; k++) {
      if (boneOf(mesh, k) !== bone) continue;
      sum.add(mesh.getVertexPosition(k, point).applyMatrix4(mesh.matrixWorld));
      count++;
    }
    return sum.divideScalar(count);
  };
  // 몸 쪽 두 방향(정면 뒤쪽, 그 부위 가운데 쪽)으로 쏘아 팔이 아닌 가장 가까운 겉면
  const firstBodyHit = (from: Vector3, bone: number) => {
    const inward = [forward.clone().negate(), centroid(bone).sub(from).normalize()];
    return inward
      .map((direction) => {
        ray.set(origin.copy(from).addScaledVector(direction, -0.4), direction);
        const hit = ray.intersectObject(mesh, false).find((each) => !ARM_BONES.has(boneOf(mesh, each.face!.a)));
        return hit ? { ...hit, distance: hit.distance - 0.4 } : null;
      })
      .filter((hit) => hit !== null)
      .sort((a, b) => a.distance - b.distance)[0];
  };
  const firstHit = (from: Vector3) => {
    ray.set(origin.copy(from).addScaledVector(forward, 0.4), forward.clone().negate());
    return ray.intersectObject(mesh, false)[0];
  };

  for (const kind of Object.keys(GESTURE_KEYFRAMES) as GestureKind[]) {
    for (let i = 0; i < FPS; i++) {
      view.setPose({ x: 0, z: 0 }, facing, "IDLE", sit, { kind, seconds: -1 });
      view.animate(1 / FPS);
    }
    const frames = GESTURE_KEYFRAMES[kind];
    const placed = new Map<BodySpot, Vector3>();
    frames.forEach((frame, f) => {
      if (!touch.has(frame.spot)) return;
      view.setPose({ x: 0, z: 0 }, facing, "IDLE", sit, { kind, seconds: hold(frames, f) });
      view.animate(1 / FPS);
      view.group.updateMatrixWorld(true);
      const body = view.group.getObjectByName("body")!;
      forward.set(0, 0, 1).transformDirection(body.matrixWorld);
      const hand = view.group.getObjectByName("handR")!.getWorldPosition(new Vector3());
      const onHead = frame.spot.startsWith("FOREHEAD") || frame.spot.startsWith("LIPS");
      const hit = firstBodyHit(hand, onHead ? HEAD_BONE : TORSO_BONE);
      const surface = hit ? colorName(mesh, hit.face!.a, look) : "nothing";
      const local = hit ? body.worldToLocal(hit.point.clone()) : null;
      const float = hit ? hit.point.distanceTo(hand) - marks.handRadius : Infinity;
      let eyeCovered = false;
      if (frame.spot.startsWith("FOREHEAD")) {
        for (const side of [1, -1]) {
          const eye = eyeVertices.filter((k) => Math.sign(position.getX(k)) === side);
          const center = new Vector3();
          for (const k of eye) center.add(mesh.getVertexPosition(k, point).applyMatrix4(mesh.matrixWorld));
          center.divideScalar(eye.length);
          const front = firstHit(center);
          if (front && ARM_BONES.has(boneOf(mesh, front.face!.a))) eyeCovered = true;
        }
      }
      const rightSurface = frame.spot.startsWith("FOREHEAD")
        ? surface === "skin"
        : frame.spot.startsWith("LIPS")
          ? surface === "skin" || surface === "mouth"
          : ["shirt", ...CLOTHES].includes(surface);
      const why = !rightSurface
        ? `겉면이 ${surface}`
        : local === null
          ? "맞은 곳 없음"
          : (placeProblem(frame.spot, local, marks) ??
            (float > FLOAT_LIMIT
              ? "손이 떠 있음"
              : float < -(1 - SINK_LIMIT) * marks.handRadius
                ? "손이 파묻힘"
                : ""));
      if (local) placed.set(frame.spot, local);
      rows.push({
        role,
        sit,
        kind,
        spot: frame.spot,
        surface,
        place: local ? [+local.x.toFixed(3), +local.y.toFixed(3), +local.z.toFixed(3)] : null,
        float: +float.toFixed(4),
        eyeCovered,
        ok: why === "",
        why,
      });
    });
    // 작은 십자는 세로 획 위가 아래보다 높고, 가로 획은 캐릭터 왼쪽(+x)에서 오른쪽으로
    for (const part of ["FOREHEAD", "LIPS", "CHEST"] as const) {
      const at = (end: string) => placed.get(`${part}_${end}` as BodySpot);
      const [up, down, left, right] = [at("UP"), at("DOWN"), at("LEFT"), at("RIGHT")];
      if (!up || !down || !left || !right) continue;
      const why = up.y <= down.y + 0.01 ? "세로 획 위아래가 바뀜" : left.x <= right.x + 0.01 ? "가로 획 좌우가 바뀜" : "";
      if (why) for (const row of rows) if (row.kind === kind && row.spot.startsWith(`${part}_`)) Object.assign(row, { ok: false, why });
    }
  }
  view.dispose();
  return rows;
}

describe("전례 동작: 그린 몸에서 손이 짚은 곳", () => {
  const rows = ROLES.flatMap(([role, look]) => [0, 1].flatMap((sit) => judge(role, look, sit)));

  it("모든 역할 x 앉음·섬 x 동작 x 단계에서 손이 그 부위 자리(이마 가운데, 입, 가슴 가운데, 그쪽 어깨)의 겉면에 닿음", () => {
    if (process.env.JUDGE_REPORT) writeFileSync(process.env.JUDGE_REPORT, JSON.stringify(rows));
    const failed = rows.filter((row) => !row.ok);
    expect(failed, JSON.stringify(failed.slice(0, 5))).toEqual([]);
    expect(rows.length).toBe(ROLES.length * 2 * Object.values(GESTURE_KEYFRAMES).flat().filter((frame) => touch.has(frame.spot)).length);
  });

  it("이마를 짚는 동안 손이 눈을 가리지 않음", () => {
    expect(rows.filter((row) => row.eyeCovered)).toEqual([]);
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
