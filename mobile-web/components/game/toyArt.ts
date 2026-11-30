import { Group, type Mesh } from "three";
import type { ToyPiece } from "@/game/art/courtyardLayout";
import { archPanel, ball, cone, contactShadow, cylinder, mergeByMaterial, roundedBox, unpickable } from "./toyKit";

const DEFAULT_RADIUS = 0.08;

// 모서리가 작게 둥글면 면을 나눠도 보이지 않으므로 삼각형 수를 아낌
function boxSegments(radius: number): number {
  if (radius <= 0.05) return 1;
  return radius < 0.2 ? 2 : 3;
}

function meshOf(piece: ToyPiece): Mesh {
  const mesh = shapeOf(piece);
  return piece.pickable === false ? unpickable(mesh) : mesh;
}

function shapeOf(piece: ToyPiece): Mesh {
  const options = { castShadow: piece.shadow, ...(piece.finish ? { finish: piece.finish } : {}) };
  const { color, position } = piece;
  switch (piece.shape) {
    case "BOX": {
      const radius = piece.radius ?? DEFAULT_RADIUS;
      const mesh = roundedBox(color, piece.size, position, { ...options, radius, segments: boxSegments(radius) });
      mesh.rotation.x = piece.tilt ?? 0;
      return mesh;
    }
    case "ARCH": {
      const [width, height, depth] = piece.size;
      const mesh = archPanel(color, { width, height, depth }, position, options);
      mesh.rotation.y = piece.yaw ?? 0;
      return mesh;
    }
    case "BALL":
      return ball(color, piece.radius, position, {
        ...options,
        ...(piece.scale ? { scale: piece.scale } : {}),
        ...(piece.segments ? { segments: piece.segments } : {}),
      });
    case "CYLINDER": {
      const mesh = cylinder(color, piece.radius, piece.height, position, {
        ...options,
        ...(piece.top === undefined ? {} : { top: piece.top }),
        ...(piece.segments === undefined ? {} : { segments: piece.segments }),
      });
      if (piece.axis === "X") mesh.rotation.z = Math.PI / 2;
      if (piece.axis === "Z") mesh.rotation.x = Math.PI / 2;
      return mesh;
    }
    case "CONE": {
      const mesh = cone(color, piece.radius, piece.height, position, {
        ...options,
        ...(piece.segments === undefined ? {} : { segments: piece.segments }),
      });
      // 겉상자 계산과 같도록 돌림을 도형에 먼저 굽고 늘임은 메시에
      mesh.geometry.rotateY(piece.spin ?? 0);
      if (piece.scale) mesh.scale.set(...piece.scale);
      return mesh;
    }
    case "SHADOW":
      return contactShadow(piece.radiusX, piece.radiusZ, position, piece.strength);
  }
}

// 조각을 소품(userData.propId) 묶음에 담아 재질별로 합침. 묶음 없는 조각끼리는 장소 전체에서 한 덩어리
export function buildToyArt(pieces: ToyPiece[]): Group {
  const root = new Group();
  const holders = new Map<string, Group>();
  for (const piece of pieces) {
    let parent = root;
    if (piece.group !== null) {
      let holder = holders.get(piece.group);
      if (!holder) {
        holder = new Group();
        holder.userData.propId = piece.group;
        holders.set(piece.group, holder);
        root.add(holder);
      }
      parent = holder;
    }
    parent.add(meshOf(piece));
  }
  return mergeByMaterial(root);
}
