import {
  BufferGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { pastelHex } from "@/game/art/pastel";
import type { Vestment } from "@/game/art/looks";
import { CHARACTER_SCALE } from "@/game/bodyScale";
import { PALETTE } from "./palette";

const VEST_NAVY = 0x7d8fb3;

type Piece = { geometry: BufferGeometry; color: number; at: [number, number, number]; tilt?: number };

function tube(top: number, bottom: number, height: number, depth: number): BufferGeometry {
  const geometry = new CylinderGeometry(top, bottom, height, 8, 1);
  geometry.rotateY(Math.PI / 8);
  geometry.scale(1, 1, depth);
  return geometry;
}

// 선 자세의 발 가운데 기준 좌표(m)
function piecesOf(kind: Vestment): Piece[] {
  if (kind === "PRIEST") {
    const albTop = 0.62;
    const albBottom = 0.05;
    const albDepth = 0.9;
    const front = (radius: number) => -0.05 + radius * Math.cos(Math.PI / 8) * albDepth;
    // 영대는 장백의 앞면을 따라 기울여 걸침
    const stoleTop = 0.6;
    const stoleBottom = 0.16;
    const radiusAt = (y: number) => 0.36 + ((albTop - y) / (albTop - albBottom)) * 0.07;
    const zTop = front(radiusAt(stoleTop)) + 0.012;
    const zBottom = front(radiusAt(stoleBottom)) + 0.012;
    const stoleLength = stoleTop - stoleBottom;
    const tilt = Math.atan2(zTop - zBottom, stoleLength);
    const stole = () => new RoundedBoxGeometry(0.075, stoleLength, 0.022, 1, 0.008);
    return [
      {
        geometry: tube(0.36, 0.43, albTop - albBottom, albDepth),
        color: PALETTE.alb,
        at: [0, (albTop + albBottom) / 2, -0.05],
      },
      {
        geometry: stole(),
        color: PALETTE.stole,
        at: [0.085, (stoleTop + stoleBottom) / 2, (zTop + zBottom) / 2],
        tilt,
      },
      {
        geometry: stole(),
        color: PALETTE.stole,
        at: [-0.085, (stoleTop + stoleBottom) / 2, (zTop + zBottom) / 2],
        tilt,
      },
    ];
  }
  return [{ geometry: tube(0.3, 0.31, 0.27, 0.78), color: VEST_NAVY, at: [0, 0.465, -0.05] }];
}

export type VestmentView = { dispose: () => void };

// 몸통 뼈에 붙여 걷기·숨쉬기 동작을 따라 움직이게 함
export function wearVestment(torso: Object3D, kind: Vestment): VestmentView {
  const holder = new Group();
  holder.position.copy(torso.position).multiplyScalar(-1);
  holder.scale.setScalar(1 / CHARACTER_SCALE);
  const materials: MeshStandardMaterial[] = [];
  const geometries: BufferGeometry[] = [];
  for (const piece of piecesOf(kind)) {
    const material = new MeshStandardMaterial({ color: pastelHex(piece.color), roughness: 1, metalness: 0 });
    const mesh = new Mesh(piece.geometry, material);
    mesh.position.set(...piece.at);
    mesh.rotation.x = piece.tilt ?? 0;
    holder.add(mesh);
    materials.push(material);
    geometries.push(piece.geometry);
  }
  torso.add(holder);
  return {
    dispose: () => {
      holder.removeFromParent();
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
    },
  };
}
