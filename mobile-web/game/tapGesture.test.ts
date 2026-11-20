import { describe, expect, it } from "vitest";
import {
  DOUBLE_TAP_PIXELS,
  DOUBLE_TAP_SECONDS,
  TAP_MAX_MOVE_PIXELS,
  TAP_MAX_SECONDS,
  classifyTap,
  createTapReader,
  isTap,
  type ScreenPoint,
} from "./tapGesture";

const at = (x: number, y: number, time: number): ScreenPoint => ({ x, y, time });

describe("isTap", () => {
  it("조금 움직이고 짧게 누르면 탭", () => {
    expect(isTap(at(100, 100, 0), at(105, 104, 0.1))).toBe(true);
  });

  it("많이 움직이면 끌기라서 탭이 아님", () => {
    expect(isTap(at(100, 100, 0), at(100 + TAP_MAX_MOVE_PIXELS + 1, 100, 0.1))).toBe(false);
  });

  it("오래 누르면 탭이 아님", () => {
    expect(isTap(at(100, 100, 0), at(100, 100, TAP_MAX_SECONDS + 0.01))).toBe(false);
  });
});

describe("classifyTap", () => {
  it("앞선 탭이 없으면 한 번 탭", () => {
    expect(classifyTap(null, at(0, 0, 1))).toBe("SINGLE");
  });

  it("짧은 간격으로 가까운 곳을 또 탭하면 더블탭", () => {
    expect(classifyTap(at(0, 0, 1), at(20, 20, 1 + DOUBLE_TAP_SECONDS - 0.01))).toBe("DOUBLE");
  });

  it("간격이 길면 한 번 탭", () => {
    expect(classifyTap(at(0, 0, 1), at(0, 0, 1 + DOUBLE_TAP_SECONDS + 0.01))).toBe("SINGLE");
  });

  it("멀리 떨어진 곳이면 한 번 탭", () => {
    expect(classifyTap(at(0, 0, 1), at(DOUBLE_TAP_PIXELS + 1, 0, 1.1))).toBe("SINGLE");
  });
});

describe("createTapReader", () => {
  it("누르고 떼면 탭, 받아들인 탭 뒤 곧바로 또 그러면 더블탭", () => {
    const reader = createTapReader();
    reader.down(1, at(50, 50, 0));
    const first = reader.up(1, at(51, 50, 0.08));
    expect(first).toEqual({ kind: "SINGLE", at: at(51, 50, 0.08) });
    reader.accept(first!);
    reader.down(2, at(55, 52, 0.2));
    expect(reader.up(2, at(55, 52, 0.26))?.kind).toBe("DOUBLE");
  });

  it("누른 채 끌었다가 제자리로 돌아와 떼도 탭이 아님", () => {
    const reader = createTapReader();
    reader.down(1, at(50, 50, 0));
    reader.move(1, at(90, 50, 0.1));
    expect(reader.up(1, at(50, 50, 0.2))).toBeNull();
  });

  it("두 손가락이 닿았던 누름은 둘 다 탭이 아님", () => {
    const reader = createTapReader();
    reader.down(1, at(50, 50, 0));
    reader.down(2, at(150, 50, 0.02));
    expect(reader.up(1, at(50, 50, 0.1))).toBeNull();
    expect(reader.up(2, at(150, 50, 0.12))).toBeNull();
    reader.down(3, at(50, 50, 1));
    expect(reader.up(3, at(50, 50, 1.1))?.kind).toBe("SINGLE");
  });

  it("게임이 버린 탭 뒤 곧바로 탭해도 한 번 탭", () => {
    const reader = createTapReader();
    reader.down(1, at(50, 50, 0));
    expect(reader.up(1, at(50, 50, 0.05))?.kind).toBe("SINGLE");
    reader.down(2, at(52, 50, 0.2));
    expect(reader.up(2, at(52, 50, 0.25))?.kind).toBe("SINGLE");
  });

  it("취소된 누름은 더블탭 판정의 앞선 탭이 되지 않음", () => {
    const reader = createTapReader();
    reader.down(1, at(50, 50, 0));
    reader.cancel(1);
    reader.down(2, at(50, 50, 0.1));
    expect(reader.up(2, at(50, 50, 0.15))?.kind).toBe("SINGLE");
  });
});
