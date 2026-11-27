import {
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  type Object3D,
} from "three";
import { CHARACTER_HEIGHT, SEAT_SURFACE_HEIGHT } from "@/game/bodyScale";
import {
  rectOf,
  type Door,
  type PlaceMap,
  type Prop,
  type PropKind,
  type Rect,
} from "@/game/worldMap";
import { PALETTE } from "./palette";
import { createShapeKit, type ShapeKit } from "./shapeKit";

export type PlaceView = {
  group: Group;
  background: number;
  setSeeThrough: (propIds: ReadonlySet<string>) => void;
  // 캐릭터를 가리면 비치게 할 수 있는 소품 메시들. 가림 검사는 이것만 대상으로 함
  seeThroughCandidates: Object3D[];
  // 처음 비칠 때 셰이더를 그 자리에서 만들면 한 프레임이 길게 멈추므로, 비친 상태로 미리 한 번 만들어 둠
  prewarm: (compile: () => void) => void;
  dispose: () => void;
};

const SEE_THROUGH_OPACITY = 0.35;
// 캐릭터 키보다 낮은 소품은 몸 일부만 가리므로 비치게 하지 않음
const SEE_THROUGH_MIN_HEIGHT = CHARACTER_HEIGHT;

type Side = "N" | "S" | "W" | "E";

const WALL_THICKNESS = 0.3;
// 카메라가 남쪽 위에서 보므로 남쪽 벽은 낮춰서 안이 가리지 않게 함
const WALL_HEIGHT: Record<Side, number> = { N: 5, W: 3.4, E: 3.4, S: 0.7 };
const DOOR_HEIGHT = 2.8;
const TOUCH = 1e-6;

const span = (rect: Rect) => ({
  x: rect.maxX - rect.minX,
  z: rect.maxZ - rect.minZ,
  cx: (rect.minX + rect.maxX) / 2,
  cz: (rect.minZ + rect.maxZ) / 2,
});

const SIDES: Side[] = ["N", "S", "W", "E"];

function edgeOf(rect: Rect, side: Side): number {
  return { N: rect.minZ, S: rect.maxZ, W: rect.minX, E: rect.maxX }[side];
}

function alongOf(rect: Rect, side: Side): [number, number] {
  return side === "N" || side === "S"
    ? [rect.minX, rect.maxX]
    : [rect.minZ, rect.maxZ];
}

const OPPOSITE: Record<Side, Side> = { N: "S", S: "N", W: "E", E: "W" };

function overlaps(a: [number, number], b: [number, number]): boolean {
  return a[0] < b[1] && b[0] < a[1];
}

// 문 영역의 어느 변이 바닥 가장자리(벽)나 막는 소품에 붙어 있는지
function doorSide(map: PlaceMap, door: Door): { side: Side; onWall: boolean } | null {
  for (const side of SIDES) {
    const edge = edgeOf(door.area, side);
    if (Math.abs(edge - edgeOf(map.floor, side)) < TOUCH) {
      return { side, onWall: true };
    }
    const attached = map.props.some((prop) => {
      if (!prop.blocks) return false;
      const rect = rectOf(prop);
      return (
        Math.abs(edge - edgeOf(rect, OPPOSITE[side])) < TOUCH &&
        overlaps(alongOf(rect, side), alongOf(door.area, side))
      );
    });
    if (attached) return { side, onWall: false };
  }
  return null;
}

// 변을 따라 [from, to] 구간에 서는 얇은 판. depth는 변에서 바깥으로 나가는 두께
function slab(
  kit: ShapeKit,
  color: number,
  side: Side,
  edge: number,
  [from, to]: [number, number],
  height: number,
  depth: number,
  offset = 0,
  bottom = 0,
): Object3D {
  const outward = side === "N" || side === "W" ? -1 : 1;
  const across = edge + outward * (offset + depth / 2);
  const middle = (from + to) / 2;
  const y = bottom + height / 2;
  return side === "N" || side === "S"
    ? kit.box(color, [to - from, height, depth], [middle, y, across])
    : kit.box(color, [depth, height, to - from], [across, y, middle]);
}

function buildGround(kit: ShapeKit, map: PlaceMap, group: Group) {
  const floor = span(map.floor);
  if (map.walled) {
    group.add(kit.box(PALETTE.churchFloor, [floor.x, 0.1, floor.z], [floor.cx, -0.05, floor.cz]));
    return;
  }
  group.add(
    kit.box(PALETTE.grassOutside, [200, 0.1, 200], [floor.cx, -0.1, floor.cz]),
    kit.box(PALETTE.grass, [floor.x, 0.1, floor.z], [floor.cx, -0.05, floor.cz]),
  );
}

// 아래만 보이는 판이라 위에서 내려다보는 3인칭에서는 보이지 않고 앉아서 올려다볼 때만 보임
function buildCeiling(kit: ShapeKit, map: PlaceMap, group: Group) {
  const floor = span(map.floor);
  const plane = kit.track(new PlaneGeometry(floor.x + WALL_THICKNESS * 2, floor.z + WALL_THICKNESS * 2));
  plane.rotateX(Math.PI / 2);
  // 아래를 향한 면은 조명을 거의 못 받아 어둡게 보이므로 조명과 상관없는 재질
  const ceiling = new Mesh(plane, kit.track(new MeshBasicMaterial({ color: PALETTE.ceiling })));
  ceiling.position.set(floor.cx, WALL_HEIGHT.N, floor.cz);
  group.add(ceiling);
}

function buildWalls(kit: ShapeKit, map: PlaceMap, group: Group) {
  const doors = map.doors.map((door) => ({ door, at: doorSide(map, door) }));
  for (const side of SIDES) {
    const edge = edgeOf(map.floor, side);
    const [start, end] = alongOf(map.floor, side);
    const gaps = doors
      .filter(({ at }) => at?.onWall && at.side === side)
      .map(({ door }) => alongOf(door.area, side))
      .sort((a, b) => a[0] - b[0]);

    let cursor = start - WALL_THICKNESS;
    for (const [from, to] of [...gaps, [end + WALL_THICKNESS, end + WALL_THICKNESS]]) {
      if (from > cursor) {
        group.add(
          slab(kit, PALETTE.wall, side, edge, [cursor, from], WALL_HEIGHT[side], WALL_THICKNESS),
        );
      }
      cursor = to;
    }
  }
}

function buildDoor(kit: ShapeKit, map: PlaceMap, door: Door, group: Group) {
  const area = span(door.area);
  group.add(kit.box(PALETTE.doorMat, [area.x, 0.04, area.z], [area.cx, 0.02, area.cz]));

  const at = doorSide(map, door);
  if (!at) return;
  const edge = edgeOf(door.area, at.side);
  const [from, to] = alongOf(door.area, at.side);
  const post = 0.25;

  if (at.onWall) {
    const height = Math.min(DOOR_HEIGHT, WALL_HEIGHT[at.side] + 0.3);
    group.add(
      slab(kit, PALETTE.door, at.side, edge, [from - post, from], height, WALL_THICKNESS + 0.1, -0.05),
      slab(kit, PALETTE.door, at.side, edge, [to, to + post], height, WALL_THICKNESS + 0.1, -0.05),
    );
    return;
  }

  // 소품 벽면에 붙은 문은 벽면에서 문 영역 쪽으로 살짝 튀어나오게 그림
  group.add(
    slab(kit, PALETTE.doorFrame, at.side, edge, [from - post, to + post], DOOR_HEIGHT + post, 0.08, -0.08),
    slab(kit, PALETTE.door, at.side, edge, [from, to], DOOR_HEIGHT, 0.08, -0.16),
    slab(kit, PALETTE.gold, at.side, edge, [(from + to) / 2 - 0.04, (from + to) / 2 + 0.04], DOOR_HEIGHT, 0.02, -0.18),
  );
}

type PropBuilder = (kit: ShapeKit, prop: Prop, map: PlaceMap) => Object3D[];

const flat =
  (color: number): PropBuilder =>
  (kit, { center, size, height }) => [
    kit.box(color, [size.x, height, size.z], [center.x, height / 2 + 0.01, center.z]),
  ];

const PROP_BUILDERS: Record<PropKind, PropBuilder> = {
  PATH: flat(PALETTE.path),
  AISLE: flat(PALETTE.aisle),

  CHURCH_FACADE: (kit, { center, size, height }) => {
    const roof = 2.6;
    const tower = Math.min(size.x, size.z) * 0.55;
    return [
      kit.box(PALETTE.facade, [size.x, height, size.z], [center.x, height / 2, center.z]),
      kit.pyramid(PALETTE.roof, [size.x + 0.6, roof, size.z + 0.6], [center.x, height + roof / 2, center.z]),
      kit.box(PALETTE.facade, [tower, 2.4, tower], [center.x, height + 1.2 + 0.8, center.z]),
      kit.pyramid(PALETTE.roof, [tower + 0.4, 1.8, tower + 0.4], [center.x, height + 3.2 + 0.9, center.z]),
    ];
  },

  TREE: (kit, { center, size, height }) => {
    const crown = Math.max(size.x, size.z) * 1.4;
    return [
      kit.cylinder(PALETTE.trunk, [size.x * 0.45, height * 0.5, size.z * 0.45], [center.x, height * 0.25, center.z]),
      kit.sphere(PALETTE.leaves, [crown, crown * 0.95, crown], [center.x, height * 0.5 + crown * 0.35, center.z]),
    ];
  },

  FLOWER_BED: (kit, { center, size, height }) => {
    const parts = [
      kit.box(PALETTE.flowerSoil, [size.x, height, size.z], [center.x, height / 2, center.z]),
      kit.box(PALETTE.flowerLeaves, [size.x - 0.2, 0.1, size.z - 0.2], [center.x, height + 0.03, center.z]),
    ];
    const columns = Math.max(2, Math.round(size.x / 0.5));
    const rows = Math.max(2, Math.round(size.z / 0.5));
    for (let column = 0; column < columns; column++) {
      for (let row = 0; row < rows; row++) {
        const color = (column + row) % 2 === 0 ? PALETTE.flowerPink : PALETTE.flowerYellow;
        parts.push(
          kit.dot(color, [0.24, 0.24, 0.24], [
            center.x - size.x / 2 + ((column + 0.5) * size.x) / columns,
            height + 0.16,
            center.z - size.z / 2 + ((row + 0.5) * size.z) / rows,
          ]),
        );
      }
    }
    return parts;
  },

  // 등받이는 긴 변 중 바닥 중심에서 먼 쪽. 앉으면 마당 안쪽을 보게 됨
  BENCH: (kit, prop, map) => {
    const { center, size, height } = prop;
    const rect = rectOf(prop);
    const floor = span(map.floor);
    const lengthwise = size.z >= size.x;
    const side: Side = lengthwise
      ? center.x < floor.cx ? "W" : "E"
      : center.z < floor.cz ? "N" : "S";
    return [
      kit.box(PALETTE.wood, [size.x * 0.84, 0.12, size.z * 0.96], [center.x, height * 0.5, center.z]),
      kit.box(PALETTE.woodDark, [size.x * 0.6, height * 0.5, size.z * 0.8], [center.x, height * 0.25, center.z]),
      slab(kit, PALETTE.woodDark, side, edgeOf(rect, side), alongOf(rect, side), height, 0.1, -0.1),
    ];
  },

  // 신자는 북쪽 제대를 보고 앉으므로 등받이는 남쪽. 사용자가 앉을 수 있는 자리에는 방석
  PEW: (kit, prop, map) => {
    const { center, size, height } = prop;
    const rect = rectOf(prop);
    const seat = SEAT_SURFACE_HEIGHT;
    const back = 0.14;
    const parts = [
      kit.box(PALETTE.wood, [size.x - 0.06, seat, size.z - back], [center.x, seat / 2, center.z - back / 2]),
      slab(kit, PALETTE.woodDark, "S", rect.maxZ, [rect.minX, rect.maxX], height, back, -back),
    ];
    for (const place of map.seats) {
      if (place.pewId !== prop.id || place.occupant !== "PLAYER") continue;
      parts.push(
        kit.box(PALETTE.cushion, [0.56, 0.07, size.z - back - 0.1], [place.position.x, seat + 0.035, center.z - back / 2]),
      );
    }
    return parts;
  },

  ALTAR: (kit, { center, size, height }) => [
    kit.box(PALETTE.altar, [size.x * 0.86, height, size.z * 0.8], [center.x, height / 2, center.z]),
    kit.box(PALETTE.altarCloth, [size.x, 0.1, size.z], [center.x, height + 0.05, center.z]),
    kit.box(PALETTE.gold, [0.1, 0.5, 0.1], [center.x, height + 0.35, center.z]),
    kit.box(PALETTE.gold, [0.32, 0.1, 0.1], [center.x, height + 0.45, center.z]),
  ],

  AMBO: (kit, { center, size, height }) => [
    kit.box(PALETTE.woodDark, [size.x * 0.6, height, size.z * 0.6], [center.x, height / 2, center.z]),
    kit.box(PALETTE.wood, [size.x, 0.1, size.z], [center.x, height + 0.05, center.z]),
    kit.box(PALETTE.altarCloth, [size.x * 0.7, 0.04, size.z * 0.5], [center.x, height + 0.12, center.z]),
  ],

  // 사제는 신자 쪽(남쪽)을 보고 앉으므로 등받이는 북쪽
  PRIEST_CHAIR: (kit, prop) => {
    const { center, size, height } = prop;
    const rect = rectOf(prop);
    const base = SEAT_SURFACE_HEIGHT - 0.06;
    return [
      kit.box(PALETTE.wood, [size.x - 0.06, base, size.z - 0.14], [center.x, base / 2, center.z + 0.07]),
      kit.box(PALETTE.aisle, [size.x * 0.8, 0.06, size.z * 0.6], [center.x, base + 0.03, center.z + 0.08]),
      slab(kit, PALETTE.woodDark, "N", rect.minZ, [rect.minX, rect.maxX], height, 0.14, -0.14),
    ];
  },

  CROSS: (kit, { center, size, height }) => {
    const bar = size.x * 0.16;
    const bottom = 1.9;
    return [
      kit.box(PALETTE.woodDark, [bar, height, size.z], [center.x, bottom + height / 2, center.z]),
      kit.box(PALETTE.woodDark, [size.x, bar, size.z], [center.x, bottom + height * 0.68, center.z]),
    ];
  },
};

export function createPlaceView(map: PlaceMap): PlaceView {
  const kit = createShapeKit();
  const group = new Group();

  buildGround(kit, map, group);
  if (map.walled) {
    buildWalls(kit, map, group);
    buildCeiling(kit, map, group);
  }
  for (const door of map.doors) buildDoor(kit, map, door, group);
  const meshesOf = new Map<string, Mesh[]>();
  for (const prop of map.props) {
    const parts = PROP_BUILDERS[prop.kind](kit, prop, map);
    const meshes: Mesh[] = [];
    for (const part of parts) {
      part.userData.propId = prop.id;
      part.traverse((node) => {
        if (node instanceof Mesh) meshes.push(node);
      });
    }
    if (prop.height >= SEE_THROUGH_MIN_HEIGHT) meshesOf.set(prop.id, meshes);
    group.add(...parts);
  }

  const solidOf = new Map<Mesh, MeshStandardMaterial>();
  let seeThrough: ReadonlySet<string> = new Set();
  const setSeeThrough = (propIds: ReadonlySet<string>) => {
    for (const id of new Set([...seeThrough, ...propIds])) {
      const fade = propIds.has(id);
      if (fade === seeThrough.has(id)) continue;
      for (const mesh of meshesOf.get(id) ?? []) {
        const solid = solidOf.get(mesh) ?? (mesh.material as MeshStandardMaterial);
        solidOf.set(mesh, solid);
        mesh.material = fade ? kit.material(solid.color.getHex(), SEE_THROUGH_OPACITY) : solid;
      }
    }
    seeThrough = new Set(propIds);
  };

  return {
    group,
    background: map.walled ? PALETTE.churchBackdrop : PALETTE.sky,
    setSeeThrough,
    seeThroughCandidates: [...meshesOf.values()].flat(),
    prewarm: (compile) => {
      if (meshesOf.size === 0) return;
      setSeeThrough(new Set(meshesOf.keys()));
      compile();
      setSeeThrough(new Set());
    },
    dispose: () => {
      group.removeFromParent();
      kit.dispose();
    },
  };
}
