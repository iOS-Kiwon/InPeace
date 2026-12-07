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
  for (const { x, z, tall } of altarCandles(width, depth)) pieces.push(...candle(x, height, z, tall));
  return pieces;
}

function altarCandles(width: number, depth: number) {
  return [-1, 1].flatMap((side) => CANDLES.map(({ inset, height: tall }) => ({ x: side * (width / 2 - inset), z: -depth * 0.22, tall })));
}

// 제대 바닥 가운데 기준
export function candleFlames(width: number, depth: number, height: number): Vec3[] {
  return altarCandles(width, depth).map(({ x, z, tall }): Vec3 => [x, flameHeight(height, tall), z]);
}

const flameHeight = (y: number, tall: number) => y + CANDLE.foot + tall + CANDLE.flame * 1.3;

// 제대 양쪽 끝에 셋씩. 바깥에서 안쪽으로 갈수록 키가 큼
export const CANDLES = [
  { inset: 0.14, height: 0.22 },
  { inset: 0.31, height: 0.27 },
  { inset: 0.48, height: 0.32 },
];
const CANDLE = { base: 0.065, foot: 0.04, radius: 0.035, flame: 0.03 };

// 받침 바닥이 y에 닿음
function candle(x: number, y: number, z: number, height: number): ToyPiece[] {
  const { base, foot, radius, flame } = CANDLE;
  return [
    part.piece({ shape: "CYLINDER", radius: base, height: foot, segments: 14 }, "gold", [x, y + foot / 2, z]),
    part.piece({ shape: "CYLINDER", radius, height, segments: 12 }, "white", [x, y + foot + height / 2, z]),
    part.ball("yellow", flame, [x, flameHeight(y, height), z], [1, 1.5, 1], { shadow: false, finish: "GLOW" }),
  ];
}

// 받침대 위 끝은 앉은 신자 눈에서 제대 너머로 보이는 높이. 꼭대기 십자까지 십자고상 아래 끝보다 낮음
export const TABERNACLE = { stand: 0.95, width: 0.52, height: 0.36, depth: 0.32, roof: 0.1, cross: 0.08 };
// 빨간 유리는 제대 위 촛불 줄보다 높아 앉은 자리에서도 촛대에 가리지 않음
export const SANCTUARY_LAMP = { x: 0.52, pole: 1.25, cup: 0.105, glass: 0.16, flame: 0.042 };

// 바닥 가운데가 원점, 앞(신자 쪽)은 +z. 받침대 위 금색 집 모양 함과 그 오른쪽(+x) 바닥에 선 감실등
export function tabernacle(depth: number): ToyPiece[] {
  const { stand, width, height, depth: deep, roof, cross } = TABERNACLE;
  const boxTop = stand + height;
  const pieces = [
    part.box("white", [width + 0.14, stand, Math.min(depth, deep + 0.14)], [0, stand / 2, 0], 0.04),
    part.box("wallShade", [width + 0.2, 0.05, Math.min(depth, deep + 0.2)], [0, stand - 0.025, 0], 0.02),
    part.box("gold", [width, height, deep], [0, stand + height / 2, 0], 0.035),
    // 문 두 짝과 가운데 십자
    part.box("yellow", [width * 0.7, height * 0.72, 0.02], [0, stand + height * 0.47, deep / 2 + 0.01], 0.01),
    part.box("gold", [0.025, height * 0.4, 0.02], [0, stand + height * 0.5, deep / 2 + 0.025], 0.008),
    part.box("gold", [0.1, 0.025, 0.02], [0, stand + height * 0.58, deep / 2 + 0.025], 0.008),
    part.piece(
      { shape: "CONE", radius: (width / 2 + 0.03) * Math.SQRT2, height: roof, segments: 4, spin: Math.PI / 4, scale: [1, 1, (deep / 2 + 0.03) / (width / 2 + 0.03)] },
      "gold",
      [0, boxTop + roof / 2, 0],
    ),
    part.box("gold", [0.025, cross, 0.025], [0, boxTop + roof + cross / 2 - 0.01, 0], 0.008),
    part.box("gold", [0.07, 0.025, 0.025], [0, boxTop + roof + cross * 0.62, 0], 0.008),
  ];
  const { x, pole, cup, glass, flame } = SANCTUARY_LAMP;
  pieces.push(
    part.piece({ shape: "CYLINDER", radius: 0.09, height: 0.04, segments: 14 }, "gold", [x, 0.02, 0]),
    part.piece({ shape: "CYLINDER", radius: 0.02, height: pole - 0.04, segments: 8 }, "gold", [x, 0.04 + (pole - 0.04) / 2, 0]),
    part.piece({ shape: "CYLINDER", radius: cup * 0.6, top: cup, height: 0.03, segments: 12 }, "gold", [x, pole + 0.015, 0]),
    // 빨간 유리 안에 켜진 불. 실제 빛 대신 밝은 노란 불꽃으로 보임
    part.piece({ shape: "CYLINDER", radius: cup * 0.85, top: cup, height: glass, segments: 14 }, "red", [x, pole + 0.03 + glass / 2, 0]),
    part.ball("yellow", flame, sanctuaryFlame(), [1, 1.5, 1], { shadow: false, finish: "GLOW" }),
  );
  return pieces;
}

// 감실 바닥 가운데 기준
export function sanctuaryFlame(): Vec3 {
  const { x, pole, glass, flame } = SANCTUARY_LAMP;
  return [x, pole + 0.03 + glass + flame * 0.7, 0];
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
