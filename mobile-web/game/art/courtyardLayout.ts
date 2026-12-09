import { rectOf, type PlaceMap, type Prop, type PropKind, type Rect } from "../worldMap";
import type { ToyColor } from "./toyPalette";
import { TOY_TREE } from "./toyTree";

export type Vec3 = [number, number, number];
export type Box = { min: Vec3; max: Vec3 };

// PROP은 맵 소품 자리, DECOR는 걸을 수 있는 바닥 위의 낮은 장식, GROUND는 납작한 바닥, OUTSIDE는 바닥 밖
export type ArtRole = "PROP" | "DECOR" | "GROUND" | "OUTSIDE";

export type ToyShape =
  // tilt는 x축 둘레 회전
  | { shape: "BOX"; size: Vec3; radius?: number; tilt?: number }
  // position은 아래 가운데, 앞면은 yaw가 0일 때 +z. yaw는 y축 둘레 회전
  | { shape: "ARCH"; size: Vec3; yaw?: number }
  | { shape: "BALL"; radius: number; scale?: Vec3; segments?: [number, number] }
  | { shape: "CYLINDER"; radius: number; height: number; top?: number; axis?: "X" | "Y" | "Z"; segments?: number }
  // spin은 y축 둘레 회전이고 scale보다 먼저 적용
  | { shape: "CONE"; radius: number; height: number; segments?: number; spin?: number; scale?: Vec3 }
  | { shape: "SHADOW"; radiusX: number; radiusZ: number; strength: number };

// group은 탭·비치기 단위인 맵 소품 id. null이면 다른 묶음 없는 조각과 재질별로 합쳐짐
export type ToyPiece = ToyShape & {
  group: string | null;
  role: ArtRole;
  color: ToyColor;
  position: Vec3;
  finish?: "MATTE" | "GLOSS" | "GLOW";
  shadow: boolean;
  // false면 탭 광선이 지나감. 천장처럼 그 아래 바닥을 노린 탭을 가로채면 안 되는 조각
  pickable?: false;
};

export const CONE_SEGMENTS = 16;

export function pieceBox(piece: ToyPiece): Box {
  const [x, y, z] = piece.position;
  const around = (half: Vec3): Box => ({
    min: [x - half[0], y - half[1], z - half[2]],
    max: [x + half[0], y + half[1], z + half[2]],
  });
  switch (piece.shape) {
    case "BOX": {
      const [w, h, d] = piece.size;
      const tilt = piece.tilt ?? 0;
      const cos = Math.abs(Math.cos(tilt));
      const sin = Math.abs(Math.sin(tilt));
      return around([w / 2, (h * cos + d * sin) / 2, (h * sin + d * cos) / 2]);
    }
    case "ARCH": {
      const [w, h, d] = piece.size;
      const cos = Math.abs(Math.cos(piece.yaw ?? 0));
      const sin = Math.abs(Math.sin(piece.yaw ?? 0));
      const halfX = (w * cos + d * sin) / 2;
      const halfZ = (w * sin + d * cos) / 2;
      return { min: [x - halfX, y, z - halfZ], max: [x + halfX, y + h, z + halfZ] };
    }
    case "BALL": {
      const [sx, sy, sz] = piece.scale ?? [1, 1, 1];
      return around([piece.radius * sx, piece.radius * sy, piece.radius * sz]);
    }
    case "CYLINDER": {
      const r = Math.max(piece.radius, piece.top ?? piece.radius);
      const half = piece.height / 2;
      const axis = piece.axis ?? "Y";
      return around(axis === "X" ? [half, r, r] : axis === "Z" ? [r, r, half] : [r, half, r]);
    }
    case "CONE": {
      const segments = piece.segments ?? CONE_SEGMENTS;
      const spin = piece.spin ?? 0;
      const [sx, sy, sz] = piece.scale ?? [1, 1, 1];
      let halfX = 0;
      let halfZ = 0;
      for (let k = 0; k < segments; k++) {
        const angle = (k / segments) * Math.PI * 2 + spin;
        halfX = Math.max(halfX, Math.abs(Math.sin(angle)) * piece.radius);
        halfZ = Math.max(halfZ, Math.abs(Math.cos(angle)) * piece.radius);
      }
      return around([halfX * sx, (piece.height / 2) * sy, halfZ * sz]);
    }
    case "SHADOW":
      return around([piece.radiusX, 0, piece.radiusZ]);
  }
}

type PieceOptions = { group?: string | null; role?: ArtRole; shadow?: boolean; finish?: "MATTE" | "GLOSS" | "GLOW"; pickable?: false };

export function maker(defaults: Required<Pick<PieceOptions, "group" | "role" | "shadow">>) {
  const piece = (shape: ToyShape, color: ToyColor, position: Vec3, options: PieceOptions = {}): ToyPiece => ({
    ...shape,
    group: options.group === undefined ? defaults.group : options.group,
    role: options.role ?? defaults.role,
    shadow: options.shadow ?? defaults.shadow,
    color,
    position,
    ...(options.finish ? { finish: options.finish } : {}),
    ...(options.pickable === false ? { pickable: false as const } : {}),
  });
  return {
    box: (color: ToyColor, size: Vec3, position: Vec3, radius?: number, options?: PieceOptions) =>
      piece({ shape: "BOX", size, ...(radius === undefined ? {} : { radius }) }, color, position, options),
    arch: (color: ToyColor, size: Vec3, position: Vec3, options?: PieceOptions, yaw?: number) =>
      piece({ shape: "ARCH", size, ...(yaw ? { yaw } : {}) }, color, position, options),
    ball: (color: ToyColor, radius: number, position: Vec3, scale?: Vec3, options?: PieceOptions) =>
      piece({ shape: "BALL", radius, ...(scale ? { scale } : {}) }, color, position, options),
    piece,
  };
}

const shadowPiece = (radiusX: number, radiusZ: number, x: number, z: number, strength: number, role: ArtRole = "PROP"): ToyPiece => ({
  shape: "SHADOW",
  radiusX,
  radiusZ,
  strength,
  group: null,
  role,
  shadow: false,
  color: "opening",
  position: [x, 0, z],
});

// 덤불과 바닥 밖 나무는 작거나 멀어서 면을 줄여도 티가 안 남
const FAR_BALL_SEGMENTS: [number, number] = [12, 9];

function bush(x: number, z: number, scale: number, role: ArtRole): ToyPiece[] {
  const { piece } = maker({ group: null, role, shadow: false });
  const blob = (color: ToyColor, radius: number, position: Vec3) =>
    piece({ shape: "BALL", radius: radius * scale, scale: [1, 0.85, 1], segments: FAR_BALL_SEGMENTS }, color, position);
  return [
    blob("leaf", 0.32, [x, 0.22 * scale, z]),
    blob("leafLight", 0.24, [x - 0.25 * scale, 0.16 * scale, z + 0.08 * scale]),
    blob("leaf", 0.22, [x + 0.26 * scale, 0.15 * scale, z - 0.04 * scale]),
  ];
}

const FLOWER_COLORS: ToyColor[] = ["red", "yellow", "purple", "pink"];

function flower(x: number, y: number, z: number, color: ToyColor, scale: number, role: ArtRole): ToyPiece[] {
  const { ball, piece } = maker({ group: null, role, shadow: false });
  return [
    piece({ shape: "CYLINDER", radius: 0.025 * scale, height: 0.22 * scale, segments: 6 }, "green", [x, y + 0.11 * scale, z]),
    ball(color, 0.11 * scale, [x, y + 0.26 * scale, z], [1, 0.8, 1]),
    ball("yellow", 0.045 * scale, [x, y + 0.31 * scale, z + 0.05 * scale]),
  ];
}

// 정면 몸채를 맵 직사각형 앞 변에서 이만큼 들여 넣어 탑, 가로등, 덤불 자리를 만듦
const BODY_INSET = 0.85;
const BODY_BACK_INSET = 0.5;
const BODY_SIDE_INSET = 0.3;
const ROOF_RISE = 2.3;
const ROOF_THICKNESS = 0.34;
const ROOF_OVERHANG = 0.25;
const TOWER = { width: 3, depth: 2.6, height: 8.2, ahead: 0.55 };
const DOOR = { width: 2, height: 2.7, depth: 0.36 };
const DOOR_FRAME = 0.45;
const ROSE_HEIGHT = 4.15;
const BELL_HEIGHT = 5.9;
export const STORY_BAND = 2.55;
export const WINDOW_ROWS = [1.45, 3.7];
const WINDOW_COLUMNS: Array<[number, number, number]> = [
  // [x, 폭, 높이]
  [4.9, 0.8, 1.25],
  [2.6, 0.7, 1.15],
];
const LANTERN_X = 3.6;
const FACADE_BUSHES = [-6.2, -5.1, -2.5, 2.5, 5.1, 6.2];

export type Maker = ReturnType<typeof maker>;

// 벽 앞면에 붙는 아치 창. (x, y, z)는 창 가운데가 닿는 벽 앞면, yaw는 벽 앞면이 향하는 쪽(0이면 +z)
export function archWindow(part: Maker, [x, y, z]: Vec3, width: number, height: number, yaw = 0): ToyPiece[] {
  const quarter = Math.abs(Math.sin(yaw)) > 0.5;
  const out = (amount: number): [number, number] => [x + Math.sin(yaw) * amount, z + Math.cos(yaw) * amount];
  const across = (size: Vec3): Vec3 => (quarter ? [size[2], size[1], size[0]] : size);
  const bottom = y - height / 2;
  const [fx, fz] = out(0.04);
  const [gx, gz] = out(0.06);
  const [mx, mz] = out(0.18);
  return [
    part.arch("wallShade", [width + 0.26, height + 0.2, 0.2], [fx, bottom - 0.1, fz], undefined, yaw),
    part.arch("glass", [width, height, 0.24], [gx, bottom, gz], { shadow: false }, yaw),
    part.box("white", across([0.07, height * 0.85, 0.12]), [mx, y - 0.02, mz], 0.03),
    part.box("white", across([width * 0.95, 0.07, 0.12]), [mx, y + height * 0.08, mz], 0.03),
  ];
}

// 둥근 장미창. (x, y, z)는 창 가운데가 닿는 벽 앞면(+z를 향함)
export function roseWindow(part: Maker, [x, y, z]: Vec3, scale = 1): ToyPiece[] {
  const disc = (color: ToyColor, radius: number, ahead: number) =>
    part.piece({ shape: "CYLINDER", radius: radius * scale, height: 0.14, axis: "Z", segments: 32 }, color, [x, y, z + ahead], { shadow: false });
  const pieces = [disc("wallShade", 0.78, 0), disc("purple", 0.64, 0.04)];
  for (let k = 0; k < 6; k++) {
    const t = (k / 6) * Math.PI * 2;
    const color: ToyColor = k % 2 ? "yellow" : "glass";
    pieces.push(part.ball(color, 0.15 * scale, [x + Math.cos(t) * 0.37 * scale, y + Math.sin(t) * 0.37 * scale, z + 0.1], undefined, { shadow: false }));
  }
  pieces.push(part.ball("yellow", 0.18 * scale, [x, y, z + 0.1], undefined, { shadow: false, finish: "GLOW" }));
  return pieces;
}

function facade(prop: Prop): ToyPiece[] {
  const rect = rectOf(prop);
  const part = maker({ group: prop.id, role: "PROP", shadow: true });
  const pieces: ToyPiece[] = [];
  const add = (piece: ToyPiece) => pieces.push(piece);
  const doorX = prop.center.x;
  const height = prop.height;
  const width = rect.maxX - rect.minX - BODY_SIDE_INSET * 2;
  const front = rect.maxZ - BODY_INSET;
  const back = rect.minZ + BODY_BACK_INSET;
  const depth = front - back;
  const cz = (front + back) / 2;

  add(part.box("white", [width, height, depth], [doorX, height / 2, cz], 0.28));
  add(part.box("wallShade", [width + 0.16, 0.38, depth + 0.16], [doorX, 0.19, cz], 0.12));
  add(part.box("wallShade", [width + 0.1, 0.16, depth + 0.1], [doorX, STORY_BAND, cz], 0.07));

  // 양쪽 경사 판 두 장이 용마루에서 만남
  const half = depth / 2 + ROOF_OVERHANG;
  const slope = Math.hypot(ROOF_RISE, half);
  const angle = Math.atan2(ROOF_RISE, half);
  for (const side of [-1, 1]) {
    add(
      part.piece(
        { shape: "BOX", size: [width + 0.3, ROOF_THICKNESS, slope + 0.2], radius: 0.15, tilt: side * angle },
        "red",
        [doorX, height + ROOF_RISE / 2 + 0.05, cz + (side * half) / 2],
      ),
    );
  }
  add(part.box("white", [width - 0.2, ROOF_RISE * 0.7, depth * 0.6], [doorX, height + ROOF_RISE * 0.3, cz], 0.1));
  add(part.piece({ shape: "CYLINDER", radius: 0.22, height: width + 0.3, axis: "X", segments: 20 }, "redDark", [doorX, height + ROOF_RISE + 0.12, cz]));

  for (const side of [-1, 1]) {
    for (const y of WINDOW_ROWS) {
      for (const [x, w, h] of WINDOW_COLUMNS) pieces.push(...archWindow(part, [doorX + side * x, y, front], w, h));
    }
  }

  // 가운데 탑은 땅에서 올라가고 정문이 탑 안에 있음
  const towerFront = front + TOWER.ahead;
  const tz = towerFront - TOWER.depth / 2;
  add(part.box("white", [TOWER.width, TOWER.height, TOWER.depth], [doorX, TOWER.height / 2, tz], 0.3));
  add(part.box("wallShade", [TOWER.width + 0.16, 0.38, TOWER.depth + 0.16], [doorX, 0.19, tz], 0.12));
  add(part.box("wallShade", [TOWER.width + 0.12, 0.18, TOWER.depth + 0.12], [doorX, 5.3, tz], 0.08));
  add(part.box("wallShade", [TOWER.width + 0.3, 0.3, TOWER.depth + 0.3], [doorX, TOWER.height, tz], 0.14));

  add(part.arch("wallShade", [DOOR.width + DOOR_FRAME, DOOR.height + 0.3, 0.3], [doorX, 0, towerFront + 0.02]));
  add(part.arch("blue", [DOOR.width, DOOR.height, DOOR.depth], [doorX, 0, towerFront + 0.06], { shadow: false }));
  const doorFace = towerFront + 0.06 + DOOR.depth / 2;
  add(part.box("blueDark", [0.06, DOOR.height - 0.3, 0.06], [doorX, (DOOR.height - 0.3) / 2, doorFace], 0.02, { shadow: false }));
  for (const side of [-1, 1]) add(part.ball("gold", 0.08, [doorX + side * 0.18, 1.1, doorFace - 0.03], undefined, { shadow: false }));

  pieces.push(...roseWindow(part, [doorX, ROSE_HEIGHT, towerFront]));

  add(part.arch("opening", [1.1, 1.7, 0.3], [doorX, BELL_HEIGHT, towerFront], { shadow: false }));
  add(part.ball("gold", 0.3, [doorX, BELL_HEIGHT + 0.7, towerFront - 0.1], [1, 1.1, 1]));

  for (const side of [-1, 1]) {
    const x = doorX + side * (TOWER.width / 2 + 0.1);
    add(part.piece({ shape: "CYLINDER", radius: 0.2, top: 0.18, height: 2.9, segments: 20 }, "white", [x, 1.45, towerFront + 0.05]));
    add(part.ball("gold", 0.22, [x, 3, towerFront + 0.05]));
  }

  // 네모뿔 지붕. 탑보다 사방으로 조금 넓게
  const roofHalfX = TOWER.width / 2 + 0.25;
  const roofHalfZ = TOWER.depth / 2 + 0.2;
  const roofBase = TOWER.height + 0.15;
  const roofHeight = 2.4;
  add(
    part.piece(
      { shape: "CONE", radius: roofHalfX * Math.SQRT2, height: roofHeight, segments: 4, spin: Math.PI / 4, scale: [1, 1, roofHalfZ / roofHalfX] },
      "red",
      [doorX, roofBase + roofHeight / 2, tz],
    ),
  );
  const peak = roofBase + roofHeight;
  add(part.ball("gold", 0.17, [doorX, peak + 0.05, tz]));
  add(part.box("gold", [0.2, 1.15, 0.2], [doorX, peak + 0.15 + 0.575, tz], 0.08));
  add(part.box("gold", [0.72, 0.2, 0.2], [doorX, peak + 0.15 + 0.78, tz], 0.08));

  const lanternZ = rect.maxZ - 0.22;
  for (const side of [-1, 1]) {
    const x = doorX + side * LANTERN_X;
    add(part.piece({ shape: "CYLINDER", radius: 0.06, top: 0.05, height: 1.9, segments: 12 }, "metal", [x, 0.95, lanternZ]));
    add(part.ball("white", 0.2, [x, 2.05, lanternZ], [1, 1.1, 1]));
    add(part.piece({ shape: "CONE", radius: 0.2, height: 0.16 }, "metal", [x, 2.3, lanternZ]));
    add(shadowPiece(0.25, 0.25, x, lanternZ, 0.25));
  }
  for (const x of FACADE_BUSHES) pieces.push(...bush(doorX + x, rect.maxZ - 0.4, 0.9, "PROP"));
  add(shadowPiece(width * 0.52, 1, doorX, front + 0.2, 0.16));
  return pieces;
}

const BED_RIM_HEIGHT = 0.36;
const BED_FLOWER_COLUMNS = 5;
const BED_FLOWER_SCALE = 1.15;

function flowerBed(prop: Prop): ToyPiece[] {
  const { center, size } = prop;
  const part = maker({ group: prop.id, role: "PROP", shadow: true });
  const pieces: ToyPiece[] = [
    part.box("white", [size.x, BED_RIM_HEIGHT, size.z], [center.x, BED_RIM_HEIGHT / 2, center.z], 0.14),
    part.box("soil", [size.x - 0.26, 0.1, size.z - 0.26], [center.x, BED_RIM_HEIGHT - 0.03, center.z], 0.05, { shadow: false, finish: "MATTE" }),
  ];
  let n = 0;
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < BED_FLOWER_COLUMNS; col++) {
      const x = center.x - size.x / 2 + 0.3 + col * ((size.x - 0.6) / (BED_FLOWER_COLUMNS - 1));
      const z = center.z - size.z / 2 + 0.36 + row * (size.z - 0.72);
      pieces.push(...flower(x, BED_RIM_HEIGHT, z, FLOWER_COLORS[n++ % FLOWER_COLORS.length], BED_FLOWER_SCALE, "PROP"));
    }
  }
  pieces.push(shadowPiece(size.x * 0.62, size.z * 0.75, center.x, center.z, 0.2));
  return pieces;
}

const BENCH = { width: 0.56, length: 1.8, seat: 0.4, back: 0.4 };

// 등받이는 길 반대쪽. 앉는 사람이 길을 봄
function bench(prop: Prop): ToyPiece[] {
  const { x, z } = prop.center;
  const outward = Math.sign(x) || 1;
  const part = maker({ group: prop.id, role: "PROP", shadow: true });
  const pieces = [
    part.box("purple", [BENCH.width, 0.1, BENCH.length], [x, BENCH.seat, z], 0.05),
    part.box("purple", [0.1, BENCH.back, BENCH.length], [x + outward * 0.26, BENCH.seat + 0.05 + BENCH.back / 2 - 0.02, z], 0.05),
    ...[-0.72, 0.72].map((dz) => part.box("metal", [0.46, BENCH.seat - 0.04, 0.1], [x + outward * 0.02, (BENCH.seat - 0.04) / 2, z + dz], 0.04)),
  ];
  return [...pieces, shadowPiece(0.5, 1.1, x, z, 0.22)];
}

// 구를 뭉친 장난감 나무와 밑동 그림자
function toyTree(x: number, z: number, scale: number, group: string | null, role: ArtRole): ToyPiece[] {
  const part = maker({ group, role, shadow: true });
  const { trunk, blobs } = TOY_TREE;
  return [
    part.piece(
      { shape: "CYLINDER", radius: trunk.radius * scale, top: trunk.top * scale, height: trunk.height * scale, segments: 12 },
      "trunk",
      [x, (trunk.height / 2) * scale, z],
    ),
    ...blobs.map(({ at, radius, tone }) =>
      part.piece(
        { shape: "BALL", radius: radius * scale, ...(role === "OUTSIDE" ? { segments: FAR_BALL_SEGMENTS } : {}) },
        tone,
        [x + at[0] * scale, at[1] * scale, z + at[2] * scale],
      ),
    ),
    shadowPiece(scale, scale, x, z, 0.28, role),
  ];
}

const tree = (prop: Prop) => toyTree(prop.center.x, prop.center.z, 1, prop.id, "PROP");

const TILE = { gap: 0.08, height: 0.06, top: 0.03, length: 1 };
// 길 밖 남쪽으로도 이어 그려 시작 화면 아래가 비지 않게 함
const PATH_BEYOND_TILES = 10;

type Tile = { piece: ToyPiece; inside: boolean };

// 두 줄 돌판. 오른쪽 줄은 반 칸 어긋나게. 길 직사각형 안에 다 드는 돌판만 길 소품 묶음
function pathTiles(map: PlaceMap, prop: Prop): Tile[] {
  const rect = rectOf(prop);
  // 정문 깔개 아래는 돌판을 깔지 않음
  const start = Math.max(rect.minZ, ...map.doors.filter((door) => overlaps(door.area, rect)).map((door) => door.area.maxZ));
  const count = Math.max(1, Math.round((rect.maxZ - start) / TILE.length));
  const step = (rect.maxZ - start) / count;
  const end = rect.maxZ + PATH_BEYOND_TILES * step;
  const middle = (rect.minX + rect.maxX) / 2;
  const columns: Array<[number, number, number]> = [
    [rect.minX + TILE.gap / 2, middle - TILE.gap / 2, 0],
    [middle + TILE.gap / 2, rect.maxX - TILE.gap / 2, step / 2],
  ];
  const tiles: Tile[] = [];
  for (const [left, right, shift] of columns) {
    const cuts = [start];
    for (let at = start + (shift || step); at < end - 1e-9; at += step) cuts.push(at);
    cuts.push(end);
    for (let k = 0; k + 1 < cuts.length; k++) {
      const [a, b] = [cuts[k], cuts[k + 1]];
      const inside = b <= rect.maxZ + 1e-9;
      const part = maker({ group: inside ? prop.id : null, role: inside ? "PROP" : "GROUND", shadow: false });
      tiles.push({
        inside,
        piece: part.box("pathStone", [right - left, TILE.height, b - a - TILE.gap], [(left + right) / 2, TILE.top - TILE.height / 2, (a + b) / 2], 0.03, { finish: "MATTE" }),
      });
    }
  }
  return tiles;
}

const path = (prop: Prop, map: PlaceMap) => pathTiles(map, prop).filter((tile) => tile.inside).map((tile) => tile.piece);

const PROP_ART: Partial<Record<PropKind, (prop: Prop, map: PlaceMap) => ToyPiece[]>> = {
  CHURCH_FACADE: facade,
  TREE: tree,
  FLOWER_BED: flowerBed,
  BENCH: bench,
  PATH: path,
};

export function propArt(map: PlaceMap, prop: Prop): ToyPiece[] {
  return PROP_ART[prop.kind]?.(prop, map) ?? [];
}

const overlaps = (a: Rect, b: Rect) => a.minX < b.maxX && b.minX < a.maxX && a.minZ < b.maxZ && b.minZ < a.maxZ;

const GROUND_BEYOND = 20;
const GRASS_MARGIN = 0.3;
const GRASS_FROM_PATH = 0.45;
const MAT = { height: 0.05, top: 0.04 };
// 성당 통로와 두 문 매트가 한 색이어야 성당 재질이 마당 재질 안에 듦
export const CARPET_COLOR: ToyColor = "burgundy";

// 바깥 땅, 앞마당 바닥, 잔디 두 덩이, 길 밖으로 이어지는 돌판, 정문 깔개
export function courtyardGround(map: PlaceMap): ToyPiece[] {
  const { floor } = map;
  const part = maker({ group: null, role: "GROUND", shadow: false });
  const cx = (floor.minX + floor.maxX) / 2;
  const width = floor.maxX - floor.minX;
  const south = floor.maxZ + GROUND_BEYOND;
  const pieces: ToyPiece[] = [
    part.box("ground", [80, 0.2, 80], [cx, -0.15, (floor.minZ + floor.maxZ) / 2], 0.05, { finish: "MATTE" }),
    part.box("plaza", [width, 0.2, south - floor.minZ], [cx, -0.1, (floor.minZ + south) / 2], 0.08, { finish: "MATTE" }),
  ];
  const facadeProp = map.props.find((prop) => prop.kind === "CHURCH_FACADE");
  const pathProp = map.props.find((prop) => prop.kind === "PATH");
  const north = facadeProp ? rectOf(facadeProp).maxZ - BODY_INSET : floor.minZ;
  if (pathProp) {
    const lane = rectOf(pathProp);
    for (const [from, to] of [
      [floor.minX + GRASS_MARGIN, lane.minX - GRASS_FROM_PATH],
      [lane.maxX + GRASS_FROM_PATH, floor.maxX - GRASS_MARGIN],
    ]) {
      pieces.push(part.box("grass", [to - from, 0.1, south - north], [(from + to) / 2, -0.03, (north + south) / 2], 0.05, { finish: "MATTE" }));
    }
    pieces.push(...pathTiles(map, pathProp).filter((tile) => !tile.inside).map((tile) => tile.piece));
  }
  for (const door of map.doors) {
    const area = door.area;
    // 정면에 붙은 문이면 문짝 앞면까지 깔아 문 아래 틈을 없앰
    const attached = facadeProp && Math.abs(area.minZ - rectOf(facadeProp).maxZ) < 1e-6;
    const back = attached ? Math.min(area.minZ, doorFaceOf(facadeProp)) : area.minZ;
    pieces.push(
      part.box(CARPET_COLOR, [area.maxX - area.minX, MAT.height, area.maxZ - back], [(area.minX + area.maxX) / 2, MAT.top - MAT.height / 2, (back + area.maxZ) / 2], 0.03),
    );
  }
  return pieces;
}

function doorFaceOf(facadeProp: Prop): number {
  return rectOf(facadeProp).maxZ - BODY_INSET + TOWER.ahead + 0.06 + DOOR.depth / 2;
}

// 몸 반지름보다 낮게 되는 크기
const DECOR_BUSH_SCALE = 0.7;
const DECOR_FLOWER_SCALE = 0.85;
const GRASS_TOP = 0.02;
const DECOR_BUSHES: Array<[number, number]> = [
  [-2.4, -3], [2.5, -2.5], [-2.4, 6], [2.4, 9.5], [-7.5, -6.2], [7.6, -6], [-4, 9.5], [7.6, 3.8], [-7.8, 9], [4.2, -6.2],
];
const DECOR_FLOWERS: Array<[number, number, ToyColor]> = [
  [-3.2, -1.2, "red"], [-2.8, -0.8, "yellow"], [3, -1, "purple"], [3.4, -1.4, "pink"],
  [-4.6, 4.8, "yellow"], [-5, 5.2, "red"], [4.6, 5.4, "purple"], [5, 5, "yellow"],
  [-2.4, 10.4, "pink"], [2.6, 11, "red"], [-7.2, 2.8, "purple"], [7.4, 1.6, "red"],
];
const DECOR_CLEARANCE = 0.08;
const HEDGE = { width: 0.6, height: 0.7, gap: 0.15 };
const OUTSIDE_TREE = { scale: 1.3, gap: 1.9, rows: [-10, -4, 2, 8, 14, 20], stagger: 1.4 };

const grow = (rect: Rect, amount: number): Rect => ({
  minX: rect.minX - amount,
  maxX: rect.maxX + amount,
  minZ: rect.minZ - amount,
  maxZ: rect.maxZ + amount,
});

const boxRect = ({ min, max }: Box): Rect => ({ minX: min[0], maxX: max[0], minZ: min[2], maxZ: max[2] });

const contains = (outer: Rect, inner: Rect) =>
  inner.minX >= outer.minX && inner.maxX <= outer.maxX && inner.minZ >= outer.minZ && inner.maxZ <= outer.maxZ;

// 잔디 위 낮은 장식과 바닥 밖 생울타리·나무. 장식 하나(덤불·꽃 한 송이)가 길·문·장애물에 걸리면 통째로 뺌
export function courtyardDecor(map: PlaceMap): ToyPiece[] {
  const keepOut = [
    ...map.props.filter((prop) => prop.blocks || prop.kind === "PATH").map((prop) => grow(rectOf(prop), DECOR_CLEARANCE)),
    ...map.doors.map((door) => grow(door.area, DECOR_CLEARANCE)),
  ];
  const fits = (pieces: ToyPiece[]) =>
    pieces.every((piece) => {
      const rect = boxRect(pieceBox(piece));
      return contains(map.floor, rect) && !keepOut.some((out) => overlaps(out, rect));
    });
  const decor = [
    ...DECOR_BUSHES.map(([x, z]) => bush(x, z, DECOR_BUSH_SCALE, "DECOR")),
    ...DECOR_FLOWERS.map(([x, z, color]) => flower(x, GRASS_TOP, z, color, DECOR_FLOWER_SCALE, "DECOR")),
  ].filter(fits);
  return [...decor.flat(), ...outside(map)];
}

// 정면 뒤 하늘에 뜬 공을 뭉친 구름. [가운데 x, 높이, z, 크기]
const CLOUDS: Array<[number, number, number, number]> = [
  [-22, 15, -38, 1.3],
  [-6, 19, -48, 1.6],
  [14, 16, -40, 1.2],
  [30, 13, -30, 1],
  [-34, 11, -22, 0.9],
];
const CLOUD_PUFFS: Array<[number, number, number, number]> = [
  // [x, y, z, 반지름]
  [0, 0, 0, 2.2],
  [-2.4, -0.5, 0.3, 1.6],
  [2.5, -0.4, 0.2, 1.7],
  [-1, 1.1, -0.2, 1.5],
  [1.3, 0.9, 0.4, 1.4],
];

function clouds(): ToyPiece[] {
  const part = maker({ group: null, role: "OUTSIDE", shadow: false });
  return CLOUDS.flatMap(([cx, cy, cz, size]) =>
    CLOUD_PUFFS.map(([x, y, z, radius]) =>
      part.piece(
        { shape: "BALL", radius: radius * size, scale: [1, 0.8, 0.8], segments: FAR_BALL_SEGMENTS },
        "cloud",
        [cx + x * size, cy + y * size, cz + z * size],
        { finish: "MATTE", pickable: false },
      ),
    ),
  );
}

function outside(map: PlaceMap): ToyPiece[] {
  const { floor } = map;
  const part = maker({ group: null, role: "OUTSIDE", shadow: true });
  const north = floor.minZ - 2;
  const south = floor.maxZ + GROUND_BEYOND;
  const pieces: ToyPiece[] = [];
  for (const [edge, side] of [[floor.minX, -1], [floor.maxX, 1]] as const) {
    const x = edge + side * (HEDGE.gap + HEDGE.width / 2);
    pieces.push(part.box("grassDark", [HEDGE.width, HEDGE.height, south - north], [x, HEDGE.height / 2 - 0.05, (north + south) / 2], 0.28));
    for (const row of OUTSIDE_TREE.rows) {
      const z = row + (side > 0 ? OUTSIDE_TREE.stagger : 0);
      const treeX = edge + side * OUTSIDE_TREE.gap;
      pieces.push(...toyTree(treeX, z, OUTSIDE_TREE.scale, null, "OUTSIDE"));
    }
  }
  return [...pieces, ...clouds()];
}
