import { SEAT_SURFACE_HEIGHT } from "../bodyScale";
import { maker, type ToyPiece, type Vec3 } from "./courtyardLayout";

// 바닥 가운데가 원점. 맵 자리로 옮기는 것은 부르는 쪽
const part = maker({ group: null, role: "PROP", shadow: true });

// 방석 위 면은 앉는 면보다 sink만큼 높아 앉으면 엉덩이가 살짝 묻힘
export const CUSHION = { thickness: 0.05, sink: 0.01 };

export function cushion(width: number, depth: number, [x, , z]: Vec3 = [0, 0, 0]): ToyPiece[] {
  const top = SEAT_SURFACE_HEIGHT + CUSHION.sink;
  return [part.box("red", [width, CUSHION.thickness, depth], [x, top - CUSHION.thickness / 2, z], 0.025)];
}

export const PEW = { back: 0.12, board: 0.07, end: 0.09, endRise: 0.06 };

// 앉는 사람은 -z를 봄. 등받이는 +z
export function pew(width: number, depth: number, height: number): ToyPiece[] {
  const seat = SEAT_SURFACE_HEIGHT;
  const { back, board, end, endRise } = PEW;
  const inner = width - end * 2;
  const seatZ = -back / 2;
  const under = seat - board;
  const pieces = [
    part.box("trunk", [inner, board, depth - back], [0, seat - board / 2, seatZ], 0.03),
    part.box("trunk", [inner - 0.1, under, depth - back - 0.24], [0, under / 2, seatZ + 0.04], 0.02),
    part.box("trunk", [inner, height - under, back], [0, (under + height) / 2, depth / 2 - back / 2], 0.04),
  ];
  for (const side of [-1, 1]) {
    pieces.push(part.box("white", [end, height + endRise, depth], [side * (width / 2 - end / 2), (height + endRise) / 2, 0], 0.04));
  }
  return pieces;
}

// 앞(신자 쪽)은 +z
export function altar(width: number, depth: number, height: number): ToyPiece[] {
  const top = 0.1;
  const body = height - top;
  const front = depth * 0.39;
  const pieces = [
    part.box("wallShade", [width * 0.88, body, depth * 0.78], [0, body / 2, 0], 0.06),
    part.box("white", [width, top, depth], [0, height - top / 2, 0], 0.05),
    part.box("red", [width * 0.42, body * 0.8, 0.04], [0, body * 0.6, front + 0.02], 0.02),
    part.box("gold", [0.06, 0.3, 0.03], [0, body * 0.62, front + 0.05], 0.015),
    part.box("gold", [0.2, 0.06, 0.03], [0, body * 0.62 + 0.06, front + 0.05], 0.015),
  ];
  for (const side of [-1, 1]) {
    const x = side * (width / 2 - 0.22);
    pieces.push(
      part.piece({ shape: "CYLINDER", radius: 0.075, height: 0.04, segments: 14 }, "gold", [x, height + 0.02, 0]),
      part.piece({ shape: "CYLINDER", radius: 0.04, height: 0.26, segments: 12 }, "white", [x, height + 0.17, 0]),
      part.ball("yellow", 0.035, [x, height + 0.345, 0], [1, 1.5, 1], { shadow: false }),
    );
  }
  return pieces;
}

const DESK = { tilt: 0.28, thickness: 0.05, depth: 0.5 };

// 읽는 사람은 -z에 서서 +z(신자 쪽)를 봄. 읽는 판은 읽는 사람 쪽으로 기울고 가장 높은 곳이 height
export function ambo(width: number, depth: number, height: number): ToyPiece[] {
  const tilt = -DESK.tilt;
  const cos = Math.cos(DESK.tilt);
  const sin = Math.sin(DESK.tilt);
  const deskY = height - (DESK.thickness * cos + DESK.depth * sin) / 2;
  const lift = DESK.thickness / 2 + 0.015;
  const column = height - 0.1;
  const face = (depth * 0.45) / 2;
  return [
    part.box("white", [width * 0.8, 0.08, depth * 0.7], [0, 0.04, 0], 0.03),
    part.box("trunk", [width * 0.55, column, depth * 0.45], [0, column / 2, 0], 0.05),
    part.piece({ shape: "BOX", size: [width * 0.92, DESK.thickness, DESK.depth], radius: 0.02, tilt }, "trunk", [0, deskY, 0]),
    part.piece({ shape: "BOX", size: [0.32, 0.03, 0.24], radius: 0.012, tilt }, "white", [0, deskY + lift * cos, -lift * sin], { shadow: false }),
    part.box("blue", [width * 0.32, column * 0.5, 0.03], [0, column * 0.55, face + 0.015], 0.012),
    part.box("gold", [0.04, 0.18, 0.02], [0, column * 0.57, face + 0.035], 0.01),
    part.box("gold", [0.12, 0.04, 0.02], [0, column * 0.57 + 0.035, face + 0.035], 0.01),
  ];
}

// 앉는 사람은 +z를 봄. 등받이는 -z
export function priestChair(width: number, depth: number, height: number): ToyPiece[] {
  const seat = SEAT_SURFACE_HEIGHT;
  const backZ = -depth / 2 + 0.07;
  const pieces = [
    part.box("trunk", [width - 0.12, seat, depth - 0.2], [0, seat / 2, 0.05], 0.04),
    ...cushion(width - 0.3, depth - 0.36, [0, 0, 0.07]),
    part.arch("trunk", [width - 0.08, height, 0.12], [0, 0, backZ]),
    part.arch("red", [width - 0.34, height - seat - 0.3, 0.04], [0, seat + 0.04, backZ + 0.08], { shadow: false }),
    part.ball("gold", 0.07, [0, height + 0.05, backZ]),
  ];
  for (const side of [-1, 1]) {
    pieces.push(part.box("white", [0.09, 0.4, depth - 0.22], [side * (width / 2 - 0.055), 0.2, 0.04], 0.04));
  }
  return pieces;
}

export const CRUCIFIX = { bottom: 1.55, bar: 0.16, depth: 0.14, arms: 0.72 };

// 뒷면이 z=0에 닿고 +z를 봄. 십자가와 금색 몸
export function crucifix(width: number, height: number): ToyPiece[] {
  const { bottom, bar, depth, arms } = CRUCIFIX;
  const z = depth / 2;
  const armY = bottom + height * arms;
  const body = depth + 0.03;
  return [
    part.box("trunk", [bar, height, depth], [0, bottom + height / 2, z], 0.04),
    part.box("trunk", [width * 0.8, bar, depth], [0, armY, z], 0.04),
    part.ball("gold", 0.085, [0, armY + 0.17, body]),
    part.ball("gold", 0.11, [0, armY - 0.12, body], [1, 2, 0.55]),
    part.piece({ shape: "CYLINDER", radius: 0.035, height: width * 0.7, axis: "X", segments: 10 }, "gold", [0, armY + 0.02, body - 0.01]),
    part.piece({ shape: "CYLINDER", radius: 0.05, top: 0.035, height: 0.55, segments: 10 }, "gold", [0, armY - 0.55, body - 0.01]),
  ];
}
