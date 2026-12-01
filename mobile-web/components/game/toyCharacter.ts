import {
  Bone,
  BufferAttribute,
  CapsuleGeometry,
  CatmullRomCurve3,
  TubeGeometry,
  Group,
  Skeleton,
  SkinnedMesh,
  Sphere,
  SphereGeometry,
  Uint16BufferAttribute,
  Vector3,
  type BufferGeometry,
  type Mesh,
  type MeshStandardMaterial,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Build, Look } from "@/game/art/looks";
import { HAIR, TOY_BODY, type Triple } from "@/game/art/toyBody";
import { HAND_RADIUS, frontSurface } from "@/game/bodyScale";
import type { ToyColor } from "./palette";
import { ball, capsule, toyMesh, toyVertexMaterial } from "./toyKit";
import { vestmentPieces } from "./vestments";

type Side = "R" | "L";
// TOY_BODY.arm.segments와 같은 개수
type Link = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;
export type BoneName =
  | "body"
  | "torso"
  | "head"
  | `arm${Side}${Link}`
  | `hand${Side}`
  | `palm${Side}`
  | `thigh${Side}`
  | `shin${Side}`
  | `shoulder${Side}`
  | `shoulderLift${Side}`;

// 동작 때 휘는 팔은 어깨에서 손까지 같은 길이로 나눈 마디 뼈들
const ARM_LINKS: Record<Side, BoneName[]> = {
  R: Array.from({ length: TOY_BODY.arm.segments }, (_, k) => `armR${k}` as BoneName),
  L: Array.from({ length: TOY_BODY.arm.segments }, (_, k) => `armL${k}` as BoneName),
};
export const armBones = (side: Side): BoneName[] => ARM_LINKS[side];

export const BONE_NAMES: BoneName[] = [
  "body",
  "torso",
  "head",
  ...armBones("R"),
  "handR",
  "palmR",
  ...armBones("L"),
  "handL",
  "palmL",
  "thighR",
  "shinR",
  "thighL",
  "shinL",
  "shoulderR",
  "shoulderL",
  "shoulderLiftR",
  "shoulderLiftL",
];

// 팔다리 뼈는 기본 자세에서 아래(-y)로 뻗음. 팔 마디와 손 뼈는 몸 뼈 바로 아래에 두고 매 프레임 자리와 방향을 정함
export const LIMB_AXIS = new Vector3(0, -1, 0);

export type ToyCharacter = {
  // 사람 하나를 한 번에 그림. 몸·얼굴·옷은 칠한 색을 정점에 담음
  mesh: SkinnedMesh;
  root: Group;
  bones: Record<BoneName, Bone>;
  dispose: () => void;
};

// chain이 있으면 정점마다 어깨에서 잰 거리로 그쪽 팔의 이웃한 마디 둘에 나눠 묶음
type Piece = { mesh: Mesh; bone: BoneName; pull?: boolean; chain?: Side };

// 어깨를 들 때 쉬는 어깨 둘레의 몸통과 덧입은 옷을 함께 끌어 팔이 몸통에서 떨어져 보이지 않게 함
// 앞으로 옮기는 몫은 앞면으로 갈수록 줄여 가슴 앞면이 함께 끌려 나오지 않게 하고, 줄이는 폭은 넓게 잡아 끌린 면이 접히지 않게 함
const SHOULDER_PULL = { radius: 0.13, frontFrom: -0.2, frontTo: 0.3 };

const { head, neck, torso, hips, leg, shoe, arm, face } = TOY_BODY;
// 체형별 엉덩이·다리·팔 굵기 배율. 짚는 곳이 있는 몸통과 머리는 바꾸지 않음
const BUILD: Record<Build, { hips: number; leg: number; arm: number }> = {
  SLIM: { hips: 1, leg: 1, arm: 1 },
  STOUT: { hips: 1.1, leg: 1.12, arm: 1.08 },
};
// 얼굴 점은 반쯤 묻어 겉면에 붙어 보이게 함
const FACE_SINK = 0.5;
// 사람 가까이 오는 시연·1인칭에서도 각지지 않게
const SEGMENTS = {
  head: [28, 20],
  body: [20, 14],
  shoe: [14, 10],
  hand: [16, 12],
  dot: [8, 5],
  bun: [16, 12],
  limb: [4, 16],
} as const satisfies Record<string, [number, number]>;
// 팔을 들거나 앉아도 화면 밖으로 잘리지 않을 만큼 넉넉한 경계
const BOUNDS = new Sphere(new Vector3(0, 0.55, 0.1), 1);

const mirror = ([x, y, z]: Triple, side: number): Triple => [x * side, y, z];

function ellipsoid(color: ToyColor, center: Triple, radius: Triple, segments: readonly [number, number]): Mesh {
  return ball(color, 1, center, { scale: radius, segments: [...segments] });
}

// 얼굴 겉면 (x, y)에 붙인 납작한 점
function faceDot(color: ToyColor, x: number, y: number, radius: Triple): Mesh {
  const { point, normal } = frontSurface(head, x, y);
  const sink = radius[2] * FACE_SINK;
  const dot = ellipsoid(
    color,
    [point[0] - normal[0] * sink, point[1] - normal[1] * sink, point[2] - normal[2] * sink],
    radius,
    SEGMENTS.dot,
  );
  dot.rotation.set(-Math.asin(normal[1]), Math.atan2(normal[0], normal[2]), 0, "YXZ");
  return dot;
}

// 얼굴 겉면을 따라 도는 고리. 관 굵기의 sink만큼 얼굴 속에 묻어 납작하게 붙어 보이게 함
function beardRing(color: ToyColor): Mesh {
  const { center, radius, tube, sink } = face.beard;
  const points = Array.from({ length: 32 }, (_, i) => {
    const angle = (i / 32) * Math.PI * 2;
    const { point, normal } = frontSurface(head, center[0] + radius[0] * Math.cos(angle), center[1] + radius[1] * Math.sin(angle));
    return new Vector3(point[0] - normal[0] * tube * sink, point[1] - normal[1] * tube * sink, point[2] - normal[2] * tube * sink);
  });
  return toyMesh(new TubeGeometry(new CatmullRomCurve3(points, true), 64, tube, 8, true), color, [0, 0, 0]);
}

function hairPieces(look: Look): Mesh[] {
  const style = HAIR.styles[look.hair];
  const radius: Triple = [
    head.radius[0] + HAIR.thickness + style.puff,
    head.radius[1] + HAIR.thickness,
    head.radius[2] + HAIR.thickness + style.puff,
  ];
  // 반구를 뒤로 기울여 앞은 이마를 드러내고 뒤통수는 덮음
  const cap = toyMesh(new SphereGeometry(1, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2), look.hairColor, head.center);
  cap.scale.set(...radius);
  cap.rotation.x = -style.tilt;
  const pieces = [cap];
  if (style.backDown > 0) {
    const back = toyMesh(
      new SphereGeometry(1, 16, 10, Math.PI, Math.PI, 0, Math.PI * style.backDown),
      look.hairColor,
      head.center,
    );
    back.scale.set(...radius);
    pieces.push(back);
  }
  if (style.bun) pieces.push(ball(look.hairColor, style.bun.radius, style.bun.at, { segments: [...SEGMENTS.bun] }));
  return pieces;
}

function piecesOf(look: Look): Piece[] {
  const build = BUILD[look.build];
  const pieces: Piece[] = [
    { mesh: ellipsoid(look.shirt, torso.center, torso.radius, SEGMENTS.body), bone: "torso", pull: true },
    {
      mesh: ellipsoid(
        look.pants,
        hips.center,
        [hips.radius[0] * build.hips, hips.radius[1], hips.radius[2] * build.hips],
        SEGMENTS.body,
      ),
      bone: "body",
    },
    { mesh: ellipsoid("skin", head.center, head.radius, SEGMENTS.head), bone: "head" },
    ...hairPieces(look).map((mesh): Piece => ({ mesh, bone: "head" })),
    { mesh: faceDot("mouth", 0, face.mouth.y, face.mouth.radius), bone: "head" },
  ];
  for (const side of [1, -1]) {
    pieces.push(
      { mesh: faceDot("eye", face.eye.x * side, face.eye.y, face.eye.radius), bone: "head" },
      { mesh: faceDot("cheek", face.cheek.x * side, face.cheek.y, face.cheek.radius), bone: "head" },
    );
  }

  for (const [side, suffix] of [[1, "L"], [-1, "R"]] as const) {
    const shoulder = mirror(arm.shoulder, side);
    const radius = arm.radius * build.arm;
    const center: Triple = [shoulder[0], shoulder[1] - arm.length / 2, shoulder[2]];
    pieces.push(
      // 어깨에서 손 가운데까지 관 하나. 아래 끝은 손 공 안에 묻힘. 마디마다 고리를 두 줄 넣어 휘어도 단면이 둥긂
      {
        mesh: toyMesh(new CapsuleGeometry(radius, arm.length, SEGMENTS.limb[0], SEGMENTS.limb[1], arm.segments * 2), look.shirt, center),
        bone: armBones(suffix)[0],
        chain: suffix,
      },
      {
        mesh: ball("skin", HAND_RADIUS, [shoulder[0], shoulder[1] - arm.length, shoulder[2]], { segments: [...SEGMENTS.hand] }),
        bone: `palm${suffix}`,
      },
    );

    const hip = mirror(leg.hip, side);
    const knee: Triple = [hip[0], hip[1] - leg.thigh, hip[2]];
    const ankle: Triple = [knee[0], knee[1] - leg.shin, knee[2]];
    const legRadius = leg.radius * build.leg;
    pieces.push(
      {
        mesh: capsule(look.pants, legRadius, leg.thigh, [hip[0], hip[1] - leg.thigh / 2, hip[2]], { segments: [...SEGMENTS.limb] }),
        bone: `thigh${suffix}`,
      },
      {
        mesh: capsule(look.pants, legRadius, leg.shin - legRadius, [knee[0], knee[1] - leg.shin / 2, knee[2]], { segments: [...SEGMENTS.limb] }),
        bone: `shin${suffix}`,
      },
      {
        mesh: ellipsoid("shoe", [ankle[0], shoe.radius[1], ankle[2] + shoe.forward], shoe.radius, SEGMENTS.shoe),
        bone: `shin${suffix}`,
      },
    );
  }

  if (look.beard) pieces.push({ mesh: beardRing(look.hairColor), bone: "head" });
  if (look.vestment) pieces.push(...vestmentPieces(look.vestment).map((piece): Piece => ({ ...piece, pull: true })));
  return pieces;
}

const smooth = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

// 쉬는 어깨 둘레 정도(near)와 그중 앞으로까지 옮기는 몫(forward)
// 옷 정점은 바로 아래 몸통 겉면 점으로 재야 셔츠와 같은 만큼 움직여 몇 mm 틈을 셔츠가 뚫지 않음
function shoulderPull(px: number, py: number, pz: number, side: number): { near: number; forward: number } {
  const [cx, cy, cz] = torso.center;
  const scale = Math.hypot((px - cx) / torso.radius[0], (py - cy) / torso.radius[1], (pz - cz) / torso.radius[2]) || 1;
  const [x, y, z] = [cx + (px - cx) / scale, cy + (py - cy) / scale, cz + (pz - cz) / scale];
  const [jx, jy, jz] = mirror(arm.shoulder, side);
  const near = smooth(1 - Math.hypot(x - jx, y - jy, z - jz) / SHOULDER_PULL.radius);
  return { near, forward: 1 - smooth((z - SHOULDER_PULL.frontFrom) / (SHOULDER_PULL.frontTo - SHOULDER_PULL.frontFrom)) };
}

// 조각마다 자리를 굳히고 색과 뼈 번호를 정점에 담음. 조각 geometry는 결과에 옮겨 담은 뒤 해제
function bakePiece({ mesh, bone, pull, chain }: Piece): BufferGeometry {
  mesh.updateMatrix();
  const geometry = (mesh.geometry as BufferGeometry).clone();
  (mesh.geometry as BufferGeometry).dispose();
  geometry.applyMatrix4(mesh.matrix);
  for (const name of Object.keys(geometry.attributes)) {
    if (name !== "position" && name !== "normal") geometry.deleteAttribute(name);
  }
  const count = geometry.getAttribute("position").count;
  const { r, g, b } = (mesh.material as MeshStandardMaterial).color;
  const colors = new Float32Array(count * 3);
  const indices = new Uint16Array(count * 4);
  const weights = new Float32Array(count * 4);
  const boneIndex = BONE_NAMES.indexOf(bone);
  const position = geometry.getAttribute("position");
  const links = chain ? [...ARM_LINKS[chain], `hand${chain}` as const].map((name) => BONE_NAMES.indexOf(name)) : [];
  const pullBones = {
    L: { shoulder: BONE_NAMES.indexOf("shoulderL"), lift: BONE_NAMES.indexOf("shoulderLiftL") },
    R: { shoulder: BONE_NAMES.indexOf("shoulderR"), lift: BONE_NAMES.indexOf("shoulderLiftR") },
  };
  for (let k = 0; k < count; k++) {
    colors[k * 3] = r;
    colors[k * 3 + 1] = g;
    colors[k * 3 + 2] = b;
    indices[k * 4] = boneIndex;
    weights[k * 4] = 1;
    if (chain) {
      // 마디 가운데 사이를 직선으로 섞음. 맨 끝은 손 뼈로 이어짐
      const along = (arm.shoulder[1] - position.getY(k)) / (arm.length / arm.segments) - 0.5;
      const at = Math.min(links.length - 2, Math.max(0, Math.floor(along)));
      const blend = Math.min(1, Math.max(0, along - at));
      indices[k * 4] = links[at];
      indices[k * 4 + 1] = links[at + 1];
      weights[k * 4] = 1 - blend;
      weights[k * 4 + 1] = blend;
      continue;
    }
    if (!pull) continue;
    // 두 어깨 둘레는 겹치지 않으므로 가까운 쪽 하나만 섞음
    const x = position.getX(k);
    const suffix = x >= 0 ? "L" : "R";
    const side = x >= 0 ? 1 : -1;
    const { near, forward } = shoulderPull(x, position.getY(k), position.getZ(k), side);
    if (near === 0) continue;
    indices[k * 4 + 1] = pullBones[suffix].shoulder;
    indices[k * 4 + 2] = pullBones[suffix].lift;
    weights[k * 4] = 1 - near;
    weights[k * 4 + 1] = near * forward;
    weights[k * 4 + 2] = near * (1 - forward);
  }
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  geometry.setAttribute("skinIndex", new Uint16BufferAttribute(indices, 4));
  geometry.setAttribute("skinWeight", new BufferAttribute(weights, 4));
  return geometry;
}

function restBones(): Record<BoneName, Bone> {
  const bones = Object.fromEntries(
    BONE_NAMES.map((name) => {
      const bone = new Bone();
      bone.name = name;
      return [name, bone];
    }),
  ) as Record<BoneName, Bone>;
  const { body } = bones;
  const place = (name: BoneName, at: Triple, parent: Bone = body) => {
    bones[name].position.set(...at);
    parent.add(bones[name]);
  };
  place("torso", [0, torso.center[1] - torso.radius[1], 0]);
  place("head", neck);
  for (const [side, suffix] of [[1, "L"], [-1, "R"]] as const) {
    const shoulder = mirror(arm.shoulder, side);
    armBones(suffix).forEach((name, k) => place(name, [shoulder[0], shoulder[1] - (arm.length / arm.segments) * k, shoulder[2]]));
    place(`hand${suffix}`, [shoulder[0], shoulder[1] - arm.length, shoulder[2]]);
    // 손 공만 묶는 뼈. 관 끝을 건드리지 않고 손 모양만 바꿈
    place(`palm${suffix}`, [shoulder[0], shoulder[1] - arm.length, shoulder[2]]);
    place(`shoulder${suffix}`, [0, 0, 0]);
    place(`shoulderLift${suffix}`, [0, 0, 0]);
    const hip = mirror(leg.hip, side);
    place(`thigh${suffix}`, hip);
    place(`shin${suffix}`, [0, -leg.thigh, 0], bones[`thigh${suffix}`]);
  }
  return bones;
}

export function createToyCharacter(look: Look): ToyCharacter {
  const parts = piecesOf(look).map(bakePiece);
  const geometry = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  if (!geometry) throw new Error("둥근 캐릭터 합치기 실패");

  const bones = restBones();
  const root = new Group();
  const mesh = new SkinnedMesh(geometry, toyVertexMaterial());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.boundingSphere = BOUNDS.clone();
  root.add(bones.body, mesh);
  root.updateMatrixWorld(true);
  const skeleton = new Skeleton(BONE_NAMES.map((name) => bones[name]));
  mesh.bind(skeleton);

  return {
    mesh,
    root,
    bones,
    dispose: () => {
      root.removeFromParent();
      geometry.dispose();
      skeleton.dispose();
    },
  };
}

