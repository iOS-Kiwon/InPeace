import { describe, expect, it } from "vitest";
import { BODY_RADIUS, CHARACTER_HEIGHT } from "../bodyScale";
import { WORLD, rectOf, type Rect } from "../worldMap";
import { CARPET_COLOR, courtyardDecor, courtyardGround, pieceBox, propArt, type Box, type ToyPiece } from "./courtyardLayout";

const map = WORLD.COURTYARD;
const TOUCH = 1e-6;
const FLAT = 0.05;
const props = map.props.map((prop) => [prop, propArt(map, prop)] as const);
const ground = courtyardGround(map);
const decor = courtyardDecor(map);
const all = [...props.flatMap(([, pieces]) => pieces), ...ground, ...decor];

const footprintInside = (box: Box, rect: Rect) =>
  box.min[0] >= rect.minX - TOUCH &&
  box.max[0] <= rect.maxX + TOUCH &&
  box.min[2] >= rect.minZ - TOUCH &&
  box.max[2] <= rect.maxZ + TOUCH;

const overlaps = (box: Box, rect: Rect) =>
  box.min[0] < rect.maxX && rect.minX < box.max[0] && box.min[2] < rect.maxZ && rect.minZ < box.max[2];

const centerX = (box: Box) => (box.min[0] + box.max[0]) / 2;

describe("앞마당 소품 배치", () => {
  it("맵의 소품마다 그림이 있고, 소품 묶음 조각은 직사각형 안에 서거나 캐릭터 키보다 높은 곳에서만 밖으로 넘침", () => {
    for (const [prop, pieces] of props) {
      const own = pieces.filter((piece) => piece.group === prop.id);
      expect(own.length, prop.id).toBeGreaterThan(0);
      for (const piece of own) {
        expect(piece.role, prop.id).toBe("PROP");
        const box = pieceBox(piece);
        const fits = footprintInside(box, rectOf(prop)) || box.min[1] >= CHARACTER_HEIGHT;
        expect(fits, `${prop.id} ${describePiece(piece)}`).toBe(true);
      }
    }
  });

  it("소품에 딸린 묶음 없는 조각은 그림자를 드리우지 않고, 원판 그림자가 아니면 직사각형 안에 섬", () => {
    for (const [prop, pieces] of props) {
      for (const piece of pieces.filter((candidate) => candidate.group === null)) {
        expect(piece.shadow, `${prop.id} ${describePiece(piece)}`).toBe(false);
        if (piece.shape === "SHADOW") continue;
        expect(footprintInside(pieceBox(piece), rectOf(prop)), `${prop.id} ${describePiece(piece)}`).toBe(true);
      }
    }
  });

  it("묶음 이름은 맵 소품 id뿐이고 원판 그림자는 모두 묶음 밖이라 한 번에 그려짐", () => {
    const ids = new Set(map.props.map((prop) => prop.id));
    for (const piece of all) {
      if (piece.group !== null) expect(ids.has(piece.group), piece.group).toBe(true);
      if (piece.shape === "SHADOW") expect(piece.group, describePiece(piece)).toBeNull();
    }
  });

  it("가운데 탑은 땅에서 올라가 정면보다 높고, 맨 위는 노란 십자가", () => {
    const [facadeProp, facade] = props.find(([prop]) => prop.kind === "CHURCH_FACADE")!;
    const doorCenter = (map.doors[0].area.minX + map.doors[0].area.maxX) / 2;
    const tower = facade.find((piece) => piece.shape === "BOX" && piece.color === "white" && pieceBox(piece).min[1] === 0 && pieceBox(piece).max[1] > facadeProp.height)!;
    expect(tower).toBeDefined();
    expect(centerX(pieceBox(tower))).toBeCloseTo(doorCenter, 6);
    const top = facade.reduce((best, piece) => (pieceBox(piece).max[1] > pieceBox(best).max[1] ? piece : best));
    expect(top.color).toBe("gold");
    expect(centerX(pieceBox(top))).toBeCloseTo(doorCenter, 6);
  });

  it("파란 문짝은 정문 가운데에서 문틀과 함께 정문 폭을 덮고, 깔개는 문짝 앞면까지 틈 없이 닿음", () => {
    const [, facade] = props.find(([prop]) => prop.kind === "CHURCH_FACADE")!;
    const door = map.doors[0].area;
    const leaf = facade.find((piece) => piece.shape === "ARCH" && piece.color === "blue")!;
    const leafBox = pieceBox(leaf);
    expect(centerX(leafBox)).toBeCloseTo((door.minX + door.maxX) / 2, 6);
    const frame = facade.find(
      (piece) => piece.shape === "ARCH" && pieceBox(piece).max[0] - pieceBox(piece).min[0] > leafBox.max[0] - leafBox.min[0],
    )!;
    expect(pieceBox(frame).min[0]).toBeLessThanOrEqual(door.minX + 0.05);
    expect(pieceBox(frame).max[0]).toBeGreaterThanOrEqual(door.maxX - 0.05);
    // 문짝 앞면에 붙은 세로 줄이 금색이면 문 가운데가 갈라져 보임
    const onLeaf = facade.filter(
      (piece) => piece.shape === "BOX" && overlaps(pieceBox(piece), { minX: leafBox.min[0], maxX: leafBox.max[0], minZ: leafBox.max[2] - 0.05, maxZ: leafBox.max[2] + 0.1 }),
    );
    for (const piece of onLeaf) expect(piece.color, describePiece(piece)).not.toBe("gold");

    const mat = ground.find((piece) => overlaps(pieceBox(piece), door) && piece.color === CARPET_COLOR)!;
    expect(pieceBox(mat).min[0]).toBeLessThanOrEqual(door.minX + TOUCH);
    expect(pieceBox(mat).max[0]).toBeGreaterThanOrEqual(door.maxX - TOUCH);
    expect(pieceBox(mat).max[2]).toBeGreaterThanOrEqual(door.maxZ - TOUCH);
    expect(pieceBox(mat).min[2]).toBeLessThanOrEqual(leafBox.max[2]);
  });

  it("벤치에는 길 반대쪽에 등받이가 있음", () => {
    for (const [prop, pieces] of props.filter(([candidate]) => candidate.kind === "BENCH")) {
      const boxes = pieces.filter((piece) => piece.group === prop.id).map(pieceBox);
      const seatTop = Math.min(...boxes.map((box) => box.max[1]));
      const back = boxes.find((box) => box.max[1] > seatTop + 0.3)!;
      expect(back, prop.id).toBeDefined();
      expect(Math.sign(centerX(back) - prop.center.x), prop.id).toBe(Math.sign(prop.center.x));
    }
  });

  it("걸을 수 있는 곳의 장식은 몸 반지름보다 낮고, 길·문·장애물과 겹치지 않으며 묶음 없이 그림자도 없음", () => {
    const keepOut = [
      ...map.props.filter((prop) => prop.blocks || prop.kind === "PATH").map(rectOf),
      ...map.doors.map((door) => door.area),
    ];
    const inside = decor.filter((piece) => piece.role === "DECOR");
    expect(inside.length).toBeGreaterThan(10);
    for (const piece of inside) {
      const box = pieceBox(piece);
      expect(box.max[1], describePiece(piece)).toBeLessThan(BODY_RADIUS);
      expect(footprintInside(box, map.floor), describePiece(piece)).toBe(true);
      for (const rect of keepOut) expect(overlaps(box, rect), describePiece(piece)).toBe(false);
      expect(piece.shadow).toBe(false);
      expect(piece.group).toBeNull();
    }
  });

  it("바닥 밖 소품은 바닥 직사각형과 겹치지 않음", () => {
    const outside = decor.filter((piece) => piece.role === "OUTSIDE");
    expect(outside.length).toBeGreaterThan(0);
    for (const piece of outside) {
      expect(overlaps(pieceBox(piece), map.floor), describePiece(piece)).toBe(false);
    }
  });

  it("바닥 조각은 납작하고 그림자를 드리우지 않음", () => {
    expect(ground.length).toBeGreaterThan(0);
    for (const piece of ground) {
      expect(piece.role).toBe("GROUND");
      expect(pieceBox(piece).max[1], describePiece(piece)).toBeLessThanOrEqual(FLAT);
      expect(piece.shadow).toBe(false);
    }
  });

  it("그림자는 몸 반지름보다 큰 조각만 드리우고, 나무는 드리움", () => {
    for (const piece of all) {
      if (piece.shadow) expect(pieceBox(piece).max[1], describePiece(piece)).toBeGreaterThanOrEqual(BODY_RADIUS);
    }
    for (const [prop, pieces] of props.filter(([candidate]) => candidate.kind === "TREE")) {
      expect(pieces.filter((piece) => piece.group === prop.id).every((piece) => piece.shadow)).toBe(true);
    }
  });

  it("몇 번을 불러도 같은 배치", () => {
    expect(courtyardDecor(map)).toEqual(decor);
    expect(courtyardGround(map)).toEqual(ground);
    for (const [prop, pieces] of props) expect(propArt(map, prop)).toEqual(pieces);
  });
});

describe("pieceBox", () => {
  const base: Omit<ToyPiece, "shape"> = { group: null, role: "PROP", shadow: false, color: "red", position: [1, 2, 3] };

  it("기운 상자는 기운 만큼 높이와 깊이가 늘어남", () => {
    const flat = pieceBox({ ...base, shape: "BOX", size: [2, 0.2, 2] });
    const tilted = pieceBox({ ...base, shape: "BOX", size: [2, 0.2, 2], tilt: Math.PI / 4 });
    expect(flat.max[1] - flat.min[1]).toBeCloseTo(0.2, 6);
    expect(tilted.max[1] - tilted.min[1]).toBeCloseTo(2.2 * Math.SQRT1_2, 6);
    expect(tilted.max[2] - tilted.min[2]).toBeCloseTo(2.2 * Math.SQRT1_2, 6);
    expect(tilted.max[0] - tilted.min[0]).toBeCloseTo(2, 6);
  });

  it("아치는 position이 아래 가운데", () => {
    const box = pieceBox({ ...base, shape: "ARCH", size: [1, 2, 0.4] });
    expect(box).toEqual({ min: [0.5, 2, 2.8], max: [1.5, 4, 3.2] });
  });

  it("45도 돌린 네모뿔은 꼭짓점이 아니라 변까지가 반폭", () => {
    const box = pieceBox({ ...base, shape: "CONE", radius: Math.SQRT2, height: 1, segments: 4, spin: Math.PI / 4, scale: [1, 1, 0.5] });
    expect(box.max[0] - box.min[0]).toBeCloseTo(2, 6);
    expect(box.max[2] - box.min[2]).toBeCloseTo(1, 6);
  });

  it("가로로 누운 원기둥은 x로 길고 y·z는 지름", () => {
    const box = pieceBox({ ...base, shape: "CYLINDER", radius: 0.2, height: 3, axis: "X" });
    expect(box.max[0] - box.min[0]).toBeCloseTo(3, 6);
    expect(box.max[1] - box.min[1]).toBeCloseTo(0.4, 6);
  });
});

function describePiece(piece: ToyPiece): string {
  return `${piece.group ?? "-"}:${piece.shape}:${piece.color}@${piece.position.map((v) => v.toFixed(2)).join(",")}`;
}
