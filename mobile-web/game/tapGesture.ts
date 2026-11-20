// 화면 좌표는 CSS 픽셀, 시각은 초
export type ScreenPoint = { x: number; y: number; time: number };

export type TapKind = "SINGLE" | "DOUBLE";

export type Tap = { kind: TapKind; at: ScreenPoint };

export const TAP_MAX_MOVE_PIXELS = 12;
export const TAP_MAX_SECONDS = 0.6;
export const DOUBLE_TAP_SECONDS = 0.3;
export const DOUBLE_TAP_PIXELS = 48;

function apart(a: ScreenPoint, b: ScreenPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function isTap(down: ScreenPoint, up: ScreenPoint): boolean {
  return (
    apart(down, up) <= TAP_MAX_MOVE_PIXELS && up.time - down.time <= TAP_MAX_SECONDS
  );
}

// 직전 탭과만 비교하므로 세 번, 네 번 연달아 탭해도 계속 DOUBLE
export function classifyTap(previous: ScreenPoint | null, tap: ScreenPoint): TapKind {
  if (!previous) return "SINGLE";
  const quick = tap.time - previous.time <= DOUBLE_TAP_SECONDS;
  return quick && apart(previous, tap) <= DOUBLE_TAP_PIXELS ? "DOUBLE" : "SINGLE";
}

export type TapReader = {
  down: (pointerId: number, point: ScreenPoint) => void;
  move: (pointerId: number, point: ScreenPoint) => void;
  up: (pointerId: number, point: ScreenPoint) => Tap | null;
  // 게임이 받아들인 탭만 더블탭의 첫 탭이 될 수 있음
  accept: (tap: Tap) => void;
  cancel: (pointerId: number) => void;
};

// 손가락이 하나라도 더 닿았던 누름은 모든 손가락을 뗄 때까지 탭으로 치지 않음
export function createTapReader(): TapReader {
  const pressed = new Map<number, { down: ScreenPoint; dragged: boolean }>();
  let multiTouch = false;
  let lastTap: ScreenPoint | null = null;

  const release = (pointerId: number) => {
    pressed.delete(pointerId);
    if (pressed.size === 0) multiTouch = false;
  };

  return {
    down: (pointerId, point) => {
      pressed.set(pointerId, { down: point, dragged: false });
      if (pressed.size > 1) multiTouch = true;
    },
    move: (pointerId, point) => {
      const press = pressed.get(pointerId);
      if (press && !isTap(press.down, { ...point, time: press.down.time })) {
        press.dragged = true;
      }
    },
    up: (pointerId, point) => {
      const press = pressed.get(pointerId);
      const counted = press && !multiTouch && !press.dragged && isTap(press.down, point);
      release(pointerId);
      if (!counted) return null;
      return { kind: classifyTap(lastTap, point), at: point };
    },
    accept: (tap) => {
      lastTap = tap.at;
    },
    cancel: release,
  };
}
