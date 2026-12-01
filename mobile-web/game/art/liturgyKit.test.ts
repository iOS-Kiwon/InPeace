import { describe, expect, it } from "vitest";
import { SEAT_SURFACE_HEIGHT, seatedHeadTop } from "../bodyScale";
import { WORLD, rectOf, type PropKind } from "../worldMap";
import { pieceBox, type ToyPiece } from "./courtyardLayout";
import { CANDLES, CRUCIFIX, CUSHION, PEW, altar, ambo, cushion, pew, priestChair, tabernacle } from "./liturgyKit";
import { apseFront } from "./churchLayout";
import { TOY_BODY } from "./toyBody";

const church = WORLD.CHURCH;
const propOf = (kind: PropKind) => church.props.find((prop) => prop.kind === kind)!;
const pewProp = propOf("PEW");
const chairProp = propOf("PRIEST_CHAIR");
const amboProp = propOf("AMBO");
const altarProp = propOf("ALTAR");
const crossProp = propOf("CROSS");
const tabernacleProp = propOf("TABERNACLE");
const TOUCH = 0.005;

// 바닥에 닿거나, 자기보다 아래에서 시작하는 다른 조각에 닿아 있음(떠 있지 않음)
function floating(pieces: ToyPiece[]): ToyPiece[] {
  const boxes = pieces.map(pieceBox);
  return pieces.filter((_, i) => {
    const box = boxes[i];
    if (box.min[1] <= TOUCH) return false;
    return !boxes.some(
      (other, j) =>
        j !== i &&
        other.min[1] < box.min[1] - 1e-6 &&
        [0, 1, 2].every((k) => other.min[k] <= box.max[k] + TOUCH && other.max[k] >= box.min[k] - TOUCH),
    );
  });
}

// (x, z) 바로 위에서 내려다볼 때 가장 높은 겉면
function surfaceAt(pieces: ToyPiece[], x: number, z: number): number {
  return Math.max(
    ...pieces
      .map(pieceBox)
      .filter(({ min, max }) => x >= min[0] && x <= max[0] && z >= min[2] && z <= max[2])
      .map(({ max }) => max[1]),
  );
}

const top = (pieces: ToyPiece[]) => Math.max(...pieces.map((piece) => pieceBox(piece).max[1]));

describe("전례 물품 크기", () => {
  it("신자석 앉는 판 윗면이 몸 비율의 앉는 면 높이", () => {
    const pieces = pew(pewProp.size.x, pewProp.size.z, pewProp.height);
    expect(surfaceAt(pieces, 0, 0)).toBeCloseTo(SEAT_SURFACE_HEIGHT, 6);
  });

  it("방석 윗면은 앉는 면보다 1cm 높아 엉덩이가 살짝 묻힘", () => {
    const pieces = cushion(0.56, 0.4);
    expect(top(pieces) - SEAT_SURFACE_HEIGHT).toBeCloseTo(CUSHION.sink, 6);
    expect(CUSHION.sink).toBeLessThanOrEqual(0.015);
  });

  it("사제석은 앉는 자리 가운데가 방석이고 등받이는 앉은 머리보다 높음", () => {
    const pieces = priestChair(chairProp.size.x, chairProp.size.z, chairProp.height);
    expect(surfaceAt(pieces, 0, 0)).toBeCloseTo(SEAT_SURFACE_HEIGHT + CUSHION.sink, 6);
    expect(chairProp.height).toBeGreaterThan(seatedHeadTop(1));
  });

  it("앉은 몸 등이 신자석·사제석 등받이를 뚫지 않음", () => {
    const back = TOY_BODY.torso.radius[2];
    expect(back).toBeLessThan(pewProp.size.z / 2 - PEW.back);
    const chair = priestChair(chairProp.size.x, chairProp.size.z, chairProp.height);
    const frontOfBack = Math.max(
      ...chair.filter((piece) => piece.shape === "ARCH").map((piece) => pieceBox(piece).max[2]),
    );
    expect(-back).toBeGreaterThan(frontOfBack);
  });

  it("독서대·제대는 맵 높이를 넘지 않음. 맵 높이로 계산한 시선 검사가 그린 모양에도 맞음", () => {
    expect(top(ambo(amboProp.size.x, amboProp.size.z, amboProp.height))).toBeLessThanOrEqual(amboProp.height + 1e-9);
    const altarPieces = altar(altarProp.size.x, altarProp.size.z, altarProp.height);
    const candles = altarPieces.filter((piece) => pieceBox(piece).min[1] >= altarProp.height - 1e-9);
    expect(top(altarPieces.filter((piece) => !candles.includes(piece)))).toBeLessThanOrEqual(altarProp.height + 1e-9);
  });

  it("감실은 제대 뒤 가운데, 십자고상 바로 아래 받침대 위", () => {
    const altarRect = rectOf(altarProp);
    const tabernacleRect = rectOf(tabernacleProp);
    expect(tabernacleProp.center.x).toBeCloseTo(altarProp.center.x, 9);
    expect(tabernacleProp.center.x).toBeCloseTo(crossProp.center.x, 9);
    expect(tabernacleRect.maxZ).toBeLessThan(altarRect.minZ);
    expect(tabernacleRect.minZ).toBeGreaterThanOrEqual(apseFront(church) - 1e-9);
    const pieces = tabernacle(tabernacleProp.size.z);
    expect(top(pieces)).toBeLessThan(CRUCIFIX.bottom);
    expect(top(pieces)).toBeLessThanOrEqual(tabernacleProp.height + 1e-9);
    // 감실 함은 십자고상 기둥 폭 안 가운데
    const box = pieces.map(pieceBox).find((each) => each.min[1] > 0.5)!;
    expect(Math.abs((box.min[0] + box.max[0]) / 2)).toBeLessThan(1e-9);
  });

  it("제대 위 촛대는 양쪽 끝에 셋씩", () => {
    const pieces = altar(altarProp.size.x, altarProp.size.z, altarProp.height);
    const candles = pieces.filter((piece) => piece.color === "white" && piece.shape === "CYLINDER");
    expect(candles.length).toBe(CANDLES.length * 2);
    expect(candles.filter((piece) => piece.position[0] < 0).length).toBe(3);
    expect(candles.filter((piece) => piece.position[0] > 0).length).toBe(3);
    for (const piece of candles) expect(Math.abs(piece.position[0]), "제대 끝 쪽").toBeGreaterThan(altarProp.size.x / 4);
  });

  it("제대·감실·감실등의 조각은 바닥이나 아래 조각에 놓여 있고 떠 있지 않음", () => {
    const altarPieces = altar(altarProp.size.x, altarProp.size.z, altarProp.height);
    const tabernaclePieces = tabernacle(tabernacleProp.size.z);
    expect(floating(altarPieces)).toEqual([]);
    expect(floating(tabernaclePieces)).toEqual([]);
    // 촛대 받침 바닥이 제대 윗면
    for (const piece of altarPieces.filter((each) => each.color === "gold" && each.shape === "CYLINDER")) {
      expect(pieceBox(piece).min[1]).toBeCloseTo(altarProp.height, 9);
    }
  });

  it("물품은 맵 직사각형 안에 섬", () => {
    for (const [prop, pieces] of [
      [pewProp, pew(pewProp.size.x, pewProp.size.z, pewProp.height)],
      [chairProp, priestChair(chairProp.size.x, chairProp.size.z, chairProp.height)],
      [amboProp, ambo(amboProp.size.x, amboProp.size.z, amboProp.height)],
      [altarProp, altar(altarProp.size.x, altarProp.size.z, altarProp.height)],
      [tabernacleProp, tabernacle(tabernacleProp.size.z)],
    ] as const) {
      for (const piece of pieces) {
        const { min, max } = pieceBox(piece);
        expect(min[0], prop.id).toBeGreaterThanOrEqual(-prop.size.x / 2 - 1e-9);
        expect(max[0], prop.id).toBeLessThanOrEqual(prop.size.x / 2 + 1e-9);
        expect(min[2], prop.id).toBeGreaterThanOrEqual(-prop.size.z / 2 - 1e-9);
        expect(max[2], prop.id).toBeLessThanOrEqual(prop.size.z / 2 + 1e-9);
      }
    }
  });
});
