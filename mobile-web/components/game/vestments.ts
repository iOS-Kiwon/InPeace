import { LatheGeometry, SphereGeometry, Vector2, type Mesh } from "three";
import type { Vestment } from "@/game/art/looks";
import { TOY_BODY } from "@/game/art/toyBody";
import { toyMesh } from "./toyKit";

export type VestmentPiece = { mesh: Mesh; bone: "torso" };

const { torso } = TOY_BODY;
// 몸통 겉에 붙는 옷 두께. 짚는 곳 높이(CLOTH_THICKNESS) 안에 들어야 손이 옷을 파고들지 않음
const ALB_GAP = 0.006;
const STOLE_GAP = 0.004;
const VEST_GAP = 0.006;
// 영대 한 줄이 덮는 각도(앞이 0, 캐릭터 왼쪽이 +). 가슴 가운데는 비워 둠
const STOLE_PHI = { start: 0.22, length: 0.26 };
const STOLE_BOTTOM = 0.2;
const DEPTH_RATIO = (torso.radius[2] + ALB_GAP) / (torso.radius[0] + ALB_GAP);

// 몸통 타원체의 그 높이 반폭
function torsoHalfWidth(y: number): number {
  const v = (y - torso.center[1]) / torso.radius[1];
  return torso.radius[0] * Math.sqrt(Math.max(0, 1 - v * v));
}

// 위는 몸통을 감싸고 허리 아래로 퍼져 발목까지 내려옴. 아래에서 위로
function albProfile(gap: number, bottom: number): Vector2[] {
  const skirt: Array<[number, number]> = [
    [0.27, 0.045],
    [0.255, 0.12],
    [0.232, 0.3],
    [0.216, 0.44],
  ];
  const upper = Array.from({ length: 9 }, (_, i) => {
    const y = 0.47 + (i / 8) * (torso.center[1] + torso.radius[1] - 0.01 - 0.47);
    return [torsoHalfWidth(y) + gap, y] as [number, number];
  });
  return [...skirt.filter(([, y]) => y >= bottom), ...upper].map(([r, y]) => new Vector2(r, y));
}

function albShell(gap: number, bottom: number, phiStart = 0, phiLength = Math.PI * 2): LatheGeometry {
  const geometry = new LatheGeometry(albProfile(gap, bottom), 28, phiStart, phiLength);
  geometry.scale(1, 1, DEPTH_RATIO);
  return geometry;
}

// 선 자세의 발 가운데 기준. 숨쉬기를 따라 움직이도록 모두 몸통 뼈에 붙임
export function vestmentPieces(kind: Vestment): VestmentPiece[] {
  if (kind === "PRIEST") {
    const alb = toyMesh(albShell(ALB_GAP, 0), "white", [0, 0, 0]);
    // 목에서 가슴 양옆으로 내려오는 녹색 영대 두 줄. 장백의 겉면을 따라 휨
    const stoles = [STOLE_PHI.start, -STOLE_PHI.start - STOLE_PHI.length].map((start) =>
      toyMesh(albShell(ALB_GAP + STOLE_GAP, STOLE_BOTTOM, start, STOLE_PHI.length), "green", [0, 0, 0]),
    );
    return [alb, ...stoles].map((mesh) => ({ mesh, bone: "torso" }));
  }
  // 독서자: 셔츠 위 남색 조끼. 어깨와 소매는 셔츠가 보임
  const vest = toyMesh(new SphereGeometry(1, 20, 8, 0, Math.PI * 2, Math.PI * 0.3, Math.PI * 0.42), "blueDark", [
    torso.center[0],
    torso.center[1],
    torso.center[2],
  ]);
  vest.scale.set(torso.radius[0] + VEST_GAP, torso.radius[1] + VEST_GAP, torso.radius[2] + VEST_GAP);
  return [{ mesh: vest, bone: "torso" }];
}
