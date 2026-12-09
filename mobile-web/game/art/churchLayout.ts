import { rectOf, type PlaceMap, type Prop, type Rect } from "../worldMap";
import { CARPET_COLOR, STORY_BAND, WINDOW_ROWS, archWindow, maker, roseWindow, type ToyPiece, type Vec3 } from "./courtyardLayout";
import { CRUCIFIX, PEW, altar, ambo, crucifix, cushion, pew, priestChair, tabernacle } from "./liturgyKit";

type Side = "N" | "S" | "W" | "E";

export const CHURCH_ROOM = {
  wall: 0.3,
  ceiling: 6,
  // 3인칭 카메라가 남쪽 벽 밖 위에서 들여다보므로 낮게
  southWall: 0.7,
  // 남쪽 벽 위 띠. 3인칭 카메라 눈보다 높아야 그 아래 사람을 가리지 않음
  southBand: { bottom: 5, top: 8.4 },
  pillars: [-9, -5, -1, 3, 7],
  windows: [-7, -3, 1, 5, 9],
  window: { width: 0.9, height: 1.3 },
  northWindowX: 4,
  apse: { width: 3.4, height: 5.1, inset: 0.25 },
};

const part = maker({ group: null, role: "PROP", shadow: false });
const unpicked = { pickable: false as const };

// 3인칭 카메라에서 바로 앞에 선 캐릭터 머리를 가리지 않는 높이
const DOOR_POST = { height: 0.85, ball: 0.09 };
const SIDES: Side[] = ["N", "S", "W", "E"];
const TOUCH = 1e-6;
const CUSHION_WIDTH = 0.56;

function edgeOf(rect: Rect, side: Side): number {
  return { N: rect.minZ, S: rect.maxZ, W: rect.minX, E: rect.maxX }[side];
}

function alongOf(rect: Rect, side: Side): [number, number] {
  return side === "N" || side === "S" ? [rect.minX, rect.maxX] : [rect.minZ, rect.maxZ];
}

// 변을 따라 [from, to]에 서는 판. inward는 변에서 방 안쪽으로 나온 거리, depth는 두께
function slab(
  side: Side,
  edge: number,
  [from, to]: [number, number],
  [bottom, top]: [number, number],
  inward: number,
  depth: number,
): { size: Vec3; at: Vec3 } {
  const intoRoom = side === "N" || side === "W" ? 1 : -1;
  const across = edge + intoRoom * (inward - depth / 2);
  const middle = (from + to) / 2;
  const height = top - bottom;
  const y = (bottom + top) / 2;
  return side === "N" || side === "S"
    ? { size: [to - from, height, depth], at: [middle, y, across] }
    : { size: [depth, height, to - from], at: [across, y, middle] };
}

function doorGaps(map: PlaceMap, side: Side): Array<[number, number]> {
  return map.doors
    .filter((door) => Math.abs(edgeOf(door.area, side) - edgeOf(map.floor, side)) < TOUCH)
    .map((door) => alongOf(door.area, side))
    .sort((a, b) => a[0] - b[0]);
}

function walls(map: PlaceMap): ToyPiece[] {
  const { wall, ceiling, southWall } = CHURCH_ROOM;
  const pieces: ToyPiece[] = [];
  for (const side of SIDES) {
    const edge = edgeOf(map.floor, side);
    const [start, end] = alongOf(map.floor, side);
    const height = side === "S" ? southWall : ceiling;
    let cursor = start - wall;
    for (const [from, to] of [...doorGaps(map, side), [end + wall, end + wall] as [number, number]]) {
      if (from > cursor) {
        const { size, at } = slab(side, edge, [cursor, from], [0, height], 0, wall);
        pieces.push(part.box("white", size, at, 0.05));
        const cap = slab(side, edge, [cursor, from], [height - 0.12, height + 0.06], 0.05, wall + 0.1);
        if (side === "S") pieces.push(part.box("wallShade", cap.size, cap.at, 0.05));
      }
      cursor = to;
    }
    if (side === "S") continue;
    // 걸레받이와 정면과 같은 높이의 층 띠
    for (const [bottom, top] of [[0, 0.3], [STORY_BAND - 0.08, STORY_BAND + 0.08]] as const) {
      const { size, at } = slab(side, edge, [start, end], [bottom, top], 0.06, 0.12);
      pieces.push(part.box("wallShade", size, at, 0.05));
    }
  }
  return pieces;
}

// 창 높이는 정면과 같은 두 줄
function sideDetail(map: PlaceMap): ToyPiece[] {
  const { floor } = map;
  const { ceiling, pillars, windows, window, northWindowX } = CHURCH_ROOM;
  const pieces: ToyPiece[] = [];
  for (const [x, yaw] of [[floor.minX, Math.PI / 2], [floor.maxX, -Math.PI / 2]] as const) {
    const inward = Math.sign(-x);
    for (const z of windows) {
      for (const y of WINDOW_ROWS) pieces.push(...archWindow(part, [x, y, z], window.width, window.height, yaw));
    }
    for (const z of pillars) {
      pieces.push(
        part.box("white", [0.56, ceiling, 0.5], [x, ceiling / 2, z], 0.12),
        part.box("wallShade", [0.72, 0.36, 0.64], [x + inward * 0.02, 0.18, z], 0.08),
        part.box("wallShade", [0.72, 0.26, 0.64], [x + inward * 0.02, ceiling - 0.45, z], 0.08, unpicked),
      );
    }
  }
  for (const side of [-1, 1]) {
    for (const y of WINDOW_ROWS) pieces.push(...archWindow(part, [side * northWindowX, y, floor.minZ], window.width, window.height));
  }
  return pieces;
}

function ceilingPieces(map: PlaceMap): ToyPiece[] {
  const { floor } = map;
  const { wall, ceiling, pillars } = CHURCH_ROOM;
  const width = floor.maxX - floor.minX;
  const depth = floor.maxZ - floor.minZ;
  const cx = (floor.minX + floor.maxX) / 2;
  const cz = (floor.minZ + floor.maxZ) / 2;
  const pieces = [
    part.box("wallShade", [width + wall * 2, 0.2, depth + wall * 2], [cx, ceiling + 0.1, cz], 0.05, unpicked),
  ];
  for (const z of pillars) {
    pieces.push(part.box("white", [width, 0.3, 0.32], [cx, ceiling - 0.15, z], 0.1, unpicked));
  }
  for (const x of [floor.minX, floor.maxX]) {
    pieces.push(part.box("wallShade", [0.3, 0.22, depth], [x, ceiling - 0.11, cz], 0.08, unpicked));
  }
  return pieces;
}

// 3인칭 카메라가 남쪽 밖에 있을 때 화면 위쪽을 채움
function southBand(map: PlaceMap): ToyPiece[] {
  const { floor } = map;
  const { wall, southBand: band } = CHURCH_ROOM;
  const width = floor.maxX - floor.minX + wall * 2;
  const cx = (floor.minX + floor.maxX) / 2;
  const z = floor.maxZ + wall / 2;
  const height = band.top - band.bottom;
  return [
    part.box("white", [width, height, wall], [cx, band.bottom + height / 2, z], 0.08, unpicked),
    part.box("wallShade", [width, 0.24, wall + 0.12], [cx, band.bottom + 0.12, z], 0.08, unpicked),
    ...roseWindow(part, [cx, band.bottom + 1.05, floor.maxZ + wall], 0.7).map((piece) => ({ ...piece, ...unpicked })),
  ];
}

// 제대 뒤 아치 벽감. 십자고상은 이 앞면에 붙음
function apse(map: PlaceMap, cross: Prop | undefined): ToyPiece[] {
  if (!cross) return [];
  const { width, height, inset } = CHURCH_ROOM.apse;
  const wallFace = map.floor.minZ;
  return [
    part.arch("wallShade", [width, height, inset / 2], [cross.center.x, 0, wallFace + inset / 4]),
    part.arch("blue", [width - 0.5, height - 0.25, inset / 2], [cross.center.x, 0, wallFace + (inset * 3) / 4]),
  ];
}

export function apseFront(map: PlaceMap): number {
  return map.floor.minZ + CHURCH_ROOM.apse.inset;
}

function doors(map: PlaceMap): ToyPiece[] {
  const { wall } = CHURCH_ROOM;
  const pieces: ToyPiece[] = [];
  for (const door of map.doors) {
    const area = door.area;
    pieces.push(
      part.box(CARPET_COLOR, [area.maxX - area.minX, 0.05, area.maxZ - area.minZ], [(area.minX + area.maxX) / 2, 0.015, (area.minZ + area.maxZ) / 2], 0.03),
    );
    if (Math.abs(area.maxZ - map.floor.maxZ) > TOUCH) continue;
    const z = map.floor.maxZ + wall / 2;
    for (const x of [area.minX - 0.17, area.maxX + 0.17]) {
      pieces.push(
        part.box("white", [0.34, DOOR_POST.height, wall + 0.14], [x, DOOR_POST.height / 2, z], 0.08, { shadow: true }),
        part.box("wallShade", [0.42, 0.1, wall + 0.2], [x, DOOR_POST.height + 0.03, z], 0.05),
        part.ball("gold", DOOR_POST.ball, [x, DOOR_POST.height + 0.08 + DOOR_POST.ball, z]),
      );
    }
  }
  return pieces;
}

function floorPieces(map: PlaceMap, altarProp: Prop | undefined): ToyPiece[] {
  const { floor } = map;
  const { wall } = CHURCH_ROOM;
  const width = floor.maxX - floor.minX;
  const cx = (floor.minX + floor.maxX) / 2;
  const pieces = [
    part.box("plaza", [width + wall * 2, 0.2, floor.maxZ - floor.minZ + wall * 2], [cx, -0.1, (floor.minZ + floor.maxZ) / 2], 0.05, { finish: "MATTE" }),
  ];
  if (altarProp) {
    const south = rectOf(altarProp).maxZ + 1;
    pieces.push(part.box("pathStone", [width, 0.03, south - floor.minZ], [cx, 0, (floor.minZ + south) / 2], 0.015, { finish: "MATTE" }));
  }
  return pieces;
}

function shadowUnder(prop: Prop, scale = 0.62, strength = 0.2): ToyPiece {
  return {
    shape: "SHADOW",
    radiusX: prop.size.x * scale,
    radiusZ: prop.size.z * scale,
    strength,
    group: null,
    role: "PROP",
    shadow: false,
    color: "opening",
    position: [prop.center.x, 0.02, prop.center.z],
  };
}

const placed = (pieces: ToyPiece[], prop: Prop, z = prop.center.z): ToyPiece[] =>
  pieces.map((piece) => ({
    ...piece,
    group: prop.id,
    position: [piece.position[0] + prop.center.x, piece.position[1], piece.position[2] + z],
  }));

export function churchPropArt(map: PlaceMap, prop: Prop): ToyPiece[] {
  const { size, height } = prop;
  switch (prop.kind) {
    case "AISLE":
      return [
        { ...part.box(CARPET_COLOR, [size.x * 0.65, 0.03, size.z], [prop.center.x, 0.012, prop.center.z], 0.015), group: prop.id },
      ];
    case "PEW": {
      const seatZ = -PEW.back / 2;
      const cushions = map.seats
        .filter((seat) => seat.pewId === prop.id && seat.occupant === "PLAYER")
        .flatMap((seat) => cushion(CUSHION_WIDTH, size.z - PEW.back - 0.1, [seat.position.x - prop.center.x, 0, seatZ]));
      return [...placed([...pew(size.x, size.z, height), ...cushions], prop), shadowUnder(prop, 0.55, 0.16)];
    }
    case "ALTAR":
      return [...placed(altar(size.x, size.z, height), prop), shadowUnder(prop)];
    case "AMBO":
      return [...placed(ambo(size.x, size.z, height), prop), shadowUnder(prop)];
    case "PRIEST_CHAIR":
      return [...placed(priestChair(size.x, size.z, height), prop), shadowUnder(prop)];
    case "CROSS":
      return placed(crucifix(size.x, height), prop, apseFront(map));
    case "TABERNACLE":
      return [...placed(tabernacle(size.z), prop), shadowUnder(prop, 0.4, 0.16)];
    default:
      return [];
  }
}

export function crucifixTop(prop: Prop): number {
  return CRUCIFIX.bottom + prop.height;
}

export function churchArt(map: PlaceMap): ToyPiece[] {
  const altarProp = map.props.find((prop) => prop.kind === "ALTAR");
  const cross = map.props.find((prop) => prop.kind === "CROSS");
  return [
    ...floorPieces(map, altarProp),
    ...walls(map),
    ...sideDetail(map),
    ...ceilingPieces(map),
    ...southBand(map),
    ...apse(map, cross),
    ...doors(map),
    ...map.props.flatMap((prop) => churchPropArt(map, prop)),
  ];
}
