import {
  blockedRects,
  distance,
  isWalkable,
  nearestWalkable,
  walkableCorners,
  type PlaceMap,
  type Rect,
  type Vec2,
} from "./worldMap";

export type Path = readonly [Vec2, ...Vec2[]];

export type PathResult =
  | { reachable: true; points: Path; goal: Vec2 }
  | { reachable: false };

export type PathSample = {
  position: Vec2;
  facing: Vec2 | null;
  arrived: boolean;
};

const EPSILON = 1e-6;

function segmentCrosses(a: Vec2, b: Vec2, rect: Rect): boolean {
  let enter = 0;
  let exit = 1;
  const axes: Array<[number, number, number, number]> = [
    [a.x, b.x - a.x, rect.minX + EPSILON, rect.maxX - EPSILON],
    [a.z, b.z - a.z, rect.minZ + EPSILON, rect.maxZ - EPSILON],
  ];
  for (const [origin, delta, min, max] of axes) {
    if (delta === 0) {
      if (origin < min || origin > max) return false;
      continue;
    }
    const t1 = (min - origin) / delta;
    const t2 = (max - origin) / delta;
    enter = Math.max(enter, Math.min(t1, t2));
    exit = Math.min(exit, Math.max(t1, t2));
    if (enter > exit) return false;
  }
  return true;
}

// 바닥이 직사각형이라 양 끝이 바닥 안이면 선분도 바닥 안. 막힌 영역만 검사
function isSegmentClear(blocked: Rect[], a: Vec2, b: Vec2): boolean {
  return !blocked.some((rect) => segmentCrosses(a, b, rect));
}

export function findPath(map: PlaceMap, start: Vec2, target: Vec2): PathResult {
  const from = isWalkable(map, start) ? start : nearestWalkable(map, start);
  const goal = nearestWalkable(map, target);
  if (!from || !goal) return { reachable: false };

  const blocked = blockedRects(map);
  const nodes = [from, ...walkableCorners(map), goal];
  const goalIndex = nodes.length - 1;
  const cost = nodes.map(() => Infinity);
  const previous = nodes.map(() => -1);
  const done = nodes.map(() => false);
  cost[0] = 0;

  for (;;) {
    let current = -1;
    for (let i = 0; i < nodes.length; i++) {
      if (!done[i] && (current === -1 || cost[i] < cost[current])) current = i;
    }
    if (current === -1 || cost[current] === Infinity) return { reachable: false };
    if (current === goalIndex) break;
    done[current] = true;

    for (let next = 0; next < nodes.length; next++) {
      if (done[next]) continue;
      const candidate = cost[current] + distance(nodes[current], nodes[next]);
      if (candidate >= cost[next]) continue;
      if (!isSegmentClear(blocked, nodes[current], nodes[next])) continue;
      cost[next] = candidate;
      previous[next] = current;
    }
  }

  const rest: Vec2[] = [];
  for (let i = goalIndex; i > 0; i = previous[i]) rest.unshift(nodes[i]);
  const points: Path =
    from === start ? [from, ...rest] : [start, from, ...rest];
  return { reachable: true, points, goal };
}

export function pathLength(points: Path): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += distance(points[i - 1], points[i]);
  }
  return total;
}

// 도중에 속도가 바뀌는 이동은 호출하는 쪽이 간 거리를 누적해서 넘김
export function samplePath(points: Path, traveled: number): PathSample {
  let remaining = Math.max(0, traveled);
  let facing: Vec2 | null = null;

  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const length = distance(a, b);
    if (length === 0) continue;
    facing = { x: (b.x - a.x) / length, z: (b.z - a.z) / length };
    if (remaining < length) {
      const t = remaining / length;
      return {
        position: { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t },
        facing,
        arrived: false,
      };
    }
    remaining -= length;
  }

  return { position: points[points.length - 1], facing, arrived: true };
}

export function followPath(
  points: Path,
  speed: number,
  elapsedSeconds: number,
): PathSample {
  return samplePath(points, speed * elapsedSeconds);
}
