import { rectOf, type PlaceMap, type Prop, type PropKind, type Rect } from "../worldMap";
import type { PaletteKey } from "./materialColors";
import type { ModelId } from "./modelManifest";
import { fitInto, fitUpright, placedBox, type Box, type Placement, type Turn } from "./placement";

// PROP은 맵 소품 직사각형 안, DECOR는 걸을 수 있는 바닥 위의 낮은 장식, OUTSIDE는 바닥 밖
export type ArtRole = "PROP" | "DECOR" | "OUTSIDE";

export type ArtPiece = { group: string; role: ArtRole; shadow: boolean } & (
  | { kind: "MODEL"; placement: Placement }
  | { kind: "BOX"; color: PaletteKey; box: Box }
);

export function pieceBox(piece: ArtPiece): Box {
  return piece.kind === "MODEL" ? placedBox(piece.placement) : piece.box;
}

const box = (x: [number, number], y: [number, number], z: [number, number]): Box => ({
  min: [x[0], y[0], z[0]],
  max: [x[1], y[1], z[1]],
});

const model = (group: string, placement: Placement, shadow = false): ArtPiece => ({
  group,
  role: "PROP",
  shadow,
  kind: "MODEL",
  placement,
});

const block = (group: string, color: PaletteKey, at: Box): ArtPiece => ({
  group,
  role: "PROP",
  shadow: false,
  kind: "BOX",
  color,
  box: at,
});

// 벽 조각은 YZ 평면에 서 있고 장식 면이 +x 쪽이라 남쪽을 보게 돌림
const FACING_SOUTH: Turn = 3;
// 정면 벽을 맵 직사각형 앞 변에서 이만큼 들여 넣어 기둥과 가로등 자리를 만듦
const FRONT_INSET = 0.7;
const WALL_THICKNESS = 0.2;
const FACADE_COLUMNS = 6;
// 큰 아치 출입구 조각에서 뚫린 폭의 비율
const DOORWAY_OPENING = 2.9 / 4;
const ROOF_HEIGHT = 2.6;
const TOWER_WIDTH = 1.9;
const TOWER_STORY = 2;
const CROSS = { height: 1.1, span: 0.64, bar: 0.14 };
const LANTERN_HEIGHT = 2.1;
const SHRUB_HEIGHT = 0.5;
const SHRUB_SPACING = 0.9;

type Slot = { model: ModelId; columns: number };
const slot = (name: string, columns = 1): Slot => ({ model: `building/${name}`, columns });
const STORIES: Slot[][] = [
  [
    slot("wall"),
    slot("wall-window-round-detailed"),
    slot("wall-doorway-wide-round", 2),
    slot("wall-window-round-detailed"),
    slot("wall"),
  ],
  [
    slot("wall-window-round-detailed"),
    slot("wall"),
    slot("wall-window-wide-round-detailed", 2),
    slot("wall"),
    slot("wall-window-round-detailed"),
  ],
];

function facade(prop: Prop): ArtPiece[] {
  const rect = rectOf(prop);
  const id = prop.id;
  const column = prop.size.x / FACADE_COLUMNS;
  const story = prop.height / STORIES.length;
  const front = rect.maxZ - FRONT_INSET;
  const wallZ: [number, number] = [front - WALL_THICKNESS, front];
  const pieces: ArtPiece[] = [];

  STORIES.forEach((row, level) => {
    let x = rect.minX;
    for (const { model: piece, columns } of row) {
      const width = column * columns;
      const at = box([x, x + width], [level * story, (level + 1) * story], wallZ);
      pieces.push(model(id, fitInto(piece, at, FACING_SOUTH)));
      x += width;
    }
  });
  for (const level of STORIES.keys()) {
    const y: [number, number] = [level * story, (level + 1) * story];
    pieces.push(
      model(id, fitInto("building/wall", box([rect.minX, rect.minX + 0.1], y, [rect.minZ, wallZ[0]]), 0)),
      model(id, fitInto("building/wall", box([rect.maxX - 0.1, rect.maxX], y, [rect.minZ, wallZ[0]]), 2)),
    );
  }

  const doorX = (rect.minX + rect.maxX) / 2;
  const opening = column * 2 * DOORWAY_OPENING;
  pieces.push(
    block(id, "door", box([doorX - opening / 2, doorX + opening / 2], [0, story], [wallZ[0] + 0.02, front - 0.08])),
    block(id, "gold", box([doorX - 0.03, doorX + 0.03], [0, story * 0.8], [front - 0.08, front - 0.07])),
  );
  for (const side of [-1, 1]) {
    const x = doorX + side * column;
    pieces.push(model(id, fitInto("building/column", box([x - 0.2, x + 0.2], [0, story], [front, front + 0.4]))));
    const lanternX = doorX + side * column * 2;
    const lantern = box([lanternX - 0.2, lanternX + 0.2], [0, LANTERN_HEIGHT], [rect.maxZ - 0.4, rect.maxZ]);
    pieces.push(model(id, fitUpright("town/lantern", lantern), true));
  }

  // 기둥과 가로등 사이 벽 밑을 덤불로 채움
  for (const [from, to] of [
    [rect.minX + 0.2, doorX - column * 2 - 0.25],
    [doorX - column * 2 + 0.25, doorX - column - 0.25],
    [doorX + column + 0.25, doorX + column * 2 - 0.25],
    [doorX + column * 2 + 0.25, rect.maxX - 0.2],
  ]) {
    const count = Math.max(1, Math.round((to - from) / SHRUB_SPACING));
    const step = (to - from) / count;
    for (let n = 0; n < count; n++) {
      const x = from + n * step;
      const turn = ((n + Math.round(from)) % 4 + 4) % 4 as Turn;
      const at = box([x, x + step], [-0.05, SHRUB_HEIGHT], [front, rect.maxZ]);
      pieces.push(model(id, fitUpright("nature/plant_bushDetailed", at, turn)));
    }
  }

  const roof = box([rect.minX, rect.maxX], [prop.height, prop.height + ROOF_HEIGHT], [rect.minZ, rect.maxZ - 0.05]);
  pieces.push(model(id, fitInto("town/roof-high-gable", roof)));

  const towerX: [number, number] = [doorX - TOWER_WIDTH / 2, doorX + TOWER_WIDTH / 2];
  const towerZ: [number, number] = [front - TOWER_WIDTH, front];
  let y = prop.height;
  for (const piece of ["castle/tower-square-base", "castle/tower-square-arch", "castle/tower-square-top-roof"]) {
    pieces.push(model(id, fitInto(piece, box(towerX, [y, y + TOWER_STORY], towerZ)), true));
    y += TOWER_STORY;
  }
  const crossZ = (towerZ[0] + towerZ[1]) / 2;
  const half = CROSS.bar / 2;
  const crossDepth: [number, number] = [crossZ - half, crossZ + half];
  const armY = y + CROSS.height * 0.62;
  pieces.push(
    block(id, "gold", box([doorX - half, doorX + half], [y, y + CROSS.height], crossDepth)),
    block(id, "gold", box([doorX - CROSS.span / 2, doorX + CROSS.span / 2], [armY, armY + CROSS.bar], crossDepth)),
  );
  return pieces;
}

const FLOWERS: ModelId[] = [
  "nature/flower_redA",
  "nature/flower_yellowB",
  "nature/flower_purpleA",
  "nature/flower_redB",
];
const FLOWER_ROWS = 2;
const FLOWER_COLUMNS = 4;
const BED_BORDER = 0.14;
const SOIL_HEIGHT = 0.14;
const FLOWER_HEIGHT = 0.5;

function flowerBed(prop: Prop): ArtPiece[] {
  const rect = rectOf(prop);
  const id = prop.id;
  const rim: [number, number] = [0, prop.height * 0.6];
  const inner = grow(rect, -BED_BORDER);
  const pieces: ArtPiece[] = [
    block(id, "flowerSoil", box([inner.minX, inner.maxX], [0, SOIL_HEIGHT], [inner.minZ, inner.maxZ])),
    model(id, fitInto("building/border", box([rect.minX, rect.maxX], rim, [rect.minZ, inner.minZ]), 1)),
    model(id, fitInto("building/border", box([rect.minX, rect.maxX], rim, [inner.maxZ, rect.maxZ]), 3)),
    model(id, fitInto("building/border", box([rect.minX, inner.minX], rim, [inner.minZ, inner.maxZ]), 2)),
    model(id, fitInto("building/border", box([inner.maxX, rect.maxX], rim, [inner.minZ, inner.maxZ]), 0)),
  ];
  const cellX = (inner.maxX - inner.minX) / FLOWER_COLUMNS;
  const cellZ = (inner.maxZ - inner.minZ) / FLOWER_ROWS;
  for (let row = 0; row < FLOWER_ROWS; row++) {
    for (let col = 0; col < FLOWER_COLUMNS; col++) {
      const x = inner.minX + col * cellX;
      const z = inner.minZ + row * cellZ;
      const flower = FLOWERS[(col + row * 2) % FLOWERS.length];
      const turn = ((col * 3 + row) % 4) as Turn;
      const at = box([x, x + cellX], [SOIL_HEIGHT - 0.06, FLOWER_HEIGHT], [z, z + cellZ]);
      pieces.push(model(id, fitUpright(flower, at, turn)));
    }
  }
  return pieces;
}

// 맵의 나무 높이는 비치기 기준이라 그대로 두고, 그림은 통통하게 보이도록 조금 낮춤
const TREE_HEIGHT = 0.82;
const BENCH_WIDTH = 0.56;
const BENCH_LENGTH = 1.8;
const BENCH_HEIGHT = 0.38;

function bench(prop: Prop): ArtPiece[] {
  const { center } = prop;
  const lengthwise = prop.size.z >= prop.size.x;
  const [halfX, halfZ] = lengthwise ? [BENCH_WIDTH / 2, BENCH_LENGTH / 2] : [BENCH_LENGTH / 2, BENCH_WIDTH / 2];
  const at = box([center.x - halfX, center.x + halfX], [0, BENCH_HEIGHT], [center.z - halfZ, center.z + halfZ]);
  return [model(prop.id, fitInto("town/stall-bench", at, lengthwise ? 0 : 1))];
}

const over = (rect: Rect, y: [number, number]) => box([rect.minX, rect.maxX], y, [rect.minZ, rect.maxZ]);

const PROP_ART: Partial<Record<PropKind, (prop: Prop) => ArtPiece[]>> = {
  CHURCH_FACADE: facade,
  TREE: (prop) => [
    model(prop.id, fitInto("nature/tree_oak", over(rectOf(prop), [0, prop.height * TREE_HEIGHT])), true),
  ],
  FLOWER_BED: flowerBed,
  BENCH: bench,
  PATH: (prop) => [model(prop.id, fitInto("town/road", over(rectOf(prop), [0, prop.height])))],
};

export const COURTYARD_ART_KINDS = Object.keys(PROP_ART) as PropKind[];

export function propArt(prop: Prop): ArtPiece[] {
  return PROP_ART[prop.kind]?.(prop) ?? [];
}

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 몸 반지름보다 낮게 되는 크기
const DECOR_KINDS: Array<{ model: ModelId; scale: number }> = [
  { model: "nature/grass_large", scale: 1.5 },
  { model: "nature/grass_large", scale: 1.3 },
  { model: "nature/plant_bush", scale: 1.6 },
  { model: "nature/plant_bush", scale: 1.3 },
  { model: "nature/flower_redA", scale: 1.25 },
  { model: "nature/flower_yellowA", scale: 1.6 },
  { model: "nature/flower_purpleA", scale: 1.5 },
  { model: "nature/flower_redB", scale: 1.4 },
  { model: "nature/mushroom_red", scale: 1.6 },
  { model: "nature/stone_smallA", scale: 1.4 },
  { model: "nature/grass", scale: 1.2 },
];
const DECOR_SEED = 20261127;
const DECOR_PER_ANCHOR = 5;
const DECOR_SPREAD = 0.8;
const DECOR_CLEARANCE = 0.08;

const grow = (rect: Rect, amount: number): Rect => ({
  minX: rect.minX - amount,
  maxX: rect.maxX + amount,
  minZ: rect.minZ - amount,
  maxZ: rect.maxZ + amount,
});

const overlaps = (at: Box, rect: Rect) =>
  at.min[0] < rect.maxX && rect.minX < at.max[0] && at.min[2] < rect.maxZ && rect.minZ < at.max[2];

const inside = (at: Box, rect: Rect) =>
  at.min[0] >= rect.minX && at.max[0] <= rect.maxX && at.min[2] >= rect.minZ && at.max[2] <= rect.maxZ;

// 나무·꽃밭 둘레, 성당 벽 아래, 길 양옆에 모아 둠
function decorAnchors(map: PlaceMap): Array<[number, number]> {
  const anchors: Array<[number, number]> = [];
  for (const prop of map.props) {
    const rect = rectOf(prop);
    if (prop.kind === "TREE") anchors.push([prop.center.x + 0.5, rect.maxZ + 0.3], [rect.minX - 0.4, prop.center.z - 0.2]);
    if (prop.kind === "FLOWER_BED") anchors.push([prop.center.x, rect.maxZ + 0.35]);
    if (prop.kind === "CHURCH_FACADE") {
      anchors.push([rect.minX + 1.2, rect.maxZ + 0.35], [rect.maxX - 1.2, rect.maxZ + 0.35], [rect.minX - 0.9, rect.maxZ - 1]);
    }
    if (prop.kind === "PATH") {
      for (const z of [-3, 5, 9.5]) anchors.push([rect.minX - 0.45, z], [rect.maxX + 0.45, z + 1.1]);
    }
  }
  return anchors;
}

const FENCE_SEGMENT = 3;
const FENCE_GAP = 0.15;
const FENCE_HEIGHT = 0.4;
const OUTSIDE_TREE_HEIGHT = 3.4;

function outside(map: PlaceMap): ArtPiece[] {
  const { floor } = map;
  const pieces: ArtPiece[] = [];
  const add = (placement: Placement, shadow = false) =>
    pieces.push({ group: "courtyard-edge", role: "OUTSIDE", shadow, kind: "MODEL", placement });
  for (let z = floor.minZ; z < floor.maxZ - 1e-6; z += FENCE_SEGMENT) {
    const zs: [number, number] = [z, Math.min(floor.maxZ, z + FENCE_SEGMENT)];
    add(fitInto("nature/fence_simple", box([floor.minX - FENCE_GAP - 0.07, floor.minX - FENCE_GAP], [0, FENCE_HEIGHT], zs), 3));
    add(fitInto("nature/fence_simple", box([floor.maxX + FENCE_GAP, floor.maxX + FENCE_GAP + 0.07], [0, FENCE_HEIGHT], zs), 1));
  }
  const treeAt = (x: number, z: number, height: number) =>
    add(fitUpright("nature/tree_oak", box([x - 1.2, x + 1.2], [0, height], [z - 1.2, z + 1.2])), true);
  for (const z of [-10, -4, 2, 8]) {
    treeAt(floor.minX - 1.7, z + (z % 4 === 0 ? 0.6 : 0), OUTSIDE_TREE_HEIGHT);
    treeAt(floor.maxX + 1.7, z + 1.4, OUTSIDE_TREE_HEIGHT * 0.9);
  }
  for (const z of [-7, -1, 5, 11]) {
    for (const x of [floor.minX - 0.6, floor.maxX + 0.6]) {
      add(fitUpright("nature/plant_bushDetailed", box([x - 0.4, x + 0.4], [-0.05, 0.6], [z - 0.4, z + 0.4])));
    }
  }
  return pieces;
}

export function courtyardDecor(map: PlaceMap): ArtPiece[] {
  const random = seeded(DECOR_SEED);
  const keepOut = [
    ...map.props.filter((prop) => prop.blocks || prop.kind === "PATH").map((prop) => grow(rectOf(prop), DECOR_CLEARANCE)),
    ...map.doors.map((door) => grow(door.area, DECOR_CLEARANCE)),
  ];
  const pieces: ArtPiece[] = [];
  decorAnchors(map).forEach(([ax, az], index) => {
    for (let n = 0; n < DECOR_PER_ANCHOR; n++) {
      const kind = DECOR_KINDS[Math.floor(random() * DECOR_KINDS.length)];
      const x = ax + (random() - 0.5) * DECOR_SPREAD;
      const z = az + (random() - 0.5) * DECOR_SPREAD;
      const turn = Math.floor(random() * 4) as Turn;
      const placement: Placement = { model: kind.model, position: [x, 0, z], scale: [kind.scale, kind.scale, kind.scale], turn };
      const at = placedBox(placement);
      if (!inside(at, map.floor) || keepOut.some((rect) => overlaps(at, rect))) continue;
      pieces.push({ group: `decor-${index}`, role: "DECOR", shadow: false, kind: "MODEL", placement });
    }
  });
  return [...pieces, ...outside(map)];
}
