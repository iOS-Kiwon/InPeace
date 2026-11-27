import { describe, expect, it } from "vitest";
import { BODY_RADIUS, CHARACTER_HEIGHT } from "../bodyScale";
import { WORLD, rectOf, type Rect } from "../worldMap";
import { courtyardDecor, pieceBox, propArt, type ArtPiece } from "./courtyardLayout";
import type { Box } from "./placement";

const map = WORLD.COURTYARD;
const TOUCH = 1e-6;
const props = map.props.map((prop) => [prop, propArt(prop)] as const);
const decor = courtyardDecor(map);

const footprintInside = (box: Box, rect: Rect) =>
  box.min[0] >= rect.minX - TOUCH &&
  box.max[0] <= rect.maxX + TOUCH &&
  box.min[2] >= rect.minZ - TOUCH &&
  box.max[2] <= rect.maxZ + TOUCH;

const overlaps = (box: Box, rect: Rect) =>
  box.min[0] < rect.maxX && rect.minX < box.max[0] && box.min[2] < rect.maxZ && rect.minZ < box.max[2];

const centerX = (box: Box) => (box.min[0] + box.max[0]) / 2;

describe("앞마당 소품 배치", () => {
  it("맵의 소품마다 그림이 있고, 조각은 모두 그 소품 직사각형 안에 서며 소품 id 그룹에 속함", () => {
    for (const [prop, pieces] of props) {
      expect(pieces.length, prop.id).toBeGreaterThan(0);
      for (const piece of pieces) {
        expect(piece.group, prop.id).toBe(prop.id);
        expect(piece.role, prop.id).toBe("PROP");
        expect(footprintInside(pieceBox(piece), rectOf(prop)), `${prop.id} ${describePiece(piece)}`).toBe(true);
      }
    }
  });

  it("성당 정면의 큰 아치 출입구와 문짝이 정문 가운데에 있음", () => {
    const [, facade] = props.find(([prop]) => prop.kind === "CHURCH_FACADE")!;
    const door = map.doors[0].area;
    const doorCenter = (door.minX + door.maxX) / 2;
    const doorway = facade.find(
      (piece) => piece.kind === "MODEL" && piece.placement.model === "building/wall-doorway-wide-round",
    )!;
    expect(centerX(pieceBox(doorway))).toBeCloseTo(doorCenter, 6);
    const leaf = facade.find((piece) => piece.kind === "BOX" && piece.color === "door")!;
    expect(pieceBox(leaf).min[0]).toBeLessThanOrEqual(door.minX);
    expect(pieceBox(leaf).max[0]).toBeGreaterThanOrEqual(door.maxX);
    // 종탑 위 십자가는 코드로 만듦
    expect(facade.some((piece) => piece.kind === "BOX" && piece.color === "gold")).toBe(true);
  });

  it("걸을 수 있는 곳의 장식은 몸 반지름보다 낮고, 길·문·장애물과 겹치지 않음", () => {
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
    }
  });

  it("바닥 밖 소품은 바닥 직사각형과 겹치지 않음", () => {
    const outside = decor.filter((piece) => piece.role === "OUTSIDE");
    expect(outside.length).toBeGreaterThan(0);
    for (const piece of outside) {
      expect(overlaps(pieceBox(piece), map.floor), describePiece(piece)).toBe(false);
    }
  });

  it("장식 그룹 id는 맵 소품 id와 겹치지 않음", () => {
    const ids = new Set(map.props.map((prop) => prop.id));
    for (const piece of decor) expect(ids.has(piece.group), piece.group).toBe(false);
  });

  it("그림자는 캐릭터 키보다 큰 조각만 드리움", () => {
    for (const piece of [...props.flatMap(([, pieces]) => pieces), ...decor]) {
      if (piece.shadow) expect(pieceBox(piece).max[1], describePiece(piece)).toBeGreaterThan(CHARACTER_HEIGHT);
    }
    const tree = props.find(([prop]) => prop.kind === "TREE")![1];
    expect(tree.every((piece) => piece.shadow)).toBe(true);
  });

  it("몇 번을 불러도 같은 배치", () => {
    expect(courtyardDecor(map)).toEqual(decor);
    for (const [prop, pieces] of props) expect(propArt(prop)).toEqual(pieces);
  });
});

function describePiece(piece: ArtPiece): string {
  return `${piece.group}:${piece.kind === "MODEL" ? piece.placement.model : piece.color}`;
}
