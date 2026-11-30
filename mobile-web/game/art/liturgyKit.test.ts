import { describe, expect, it } from "vitest";
import { SEAT_SURFACE_HEIGHT, seatedHeadTop } from "../bodyScale";
import { WORLD, type PropKind } from "../worldMap";
import { pieceBox, type ToyPiece } from "./courtyardLayout";
import { CUSHION, PEW, altar, ambo, cushion, pew, priestChair } from "./liturgyKit";
import { TOY_BODY } from "./toyBody";

const church = WORLD.CHURCH;
const propOf = (kind: PropKind) => church.props.find((prop) => prop.kind === kind)!;
const pewProp = propOf("PEW");
const chairProp = propOf("PRIEST_CHAIR");
const amboProp = propOf("AMBO");
const altarProp = propOf("ALTAR");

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

  it("물품은 맵 직사각형 안에 섬", () => {
    for (const [prop, pieces] of [
      [pewProp, pew(pewProp.size.x, pewProp.size.z, pewProp.height)],
      [chairProp, priestChair(chairProp.size.x, chairProp.size.z, chairProp.height)],
      [amboProp, ambo(amboProp.size.x, amboProp.size.z, amboProp.height)],
      [altarProp, altar(altarProp.size.x, altarProp.size.z, altarProp.height)],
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
