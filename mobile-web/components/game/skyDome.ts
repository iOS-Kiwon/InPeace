import { BackSide, BufferAttribute, Color, Mesh, MeshBasicMaterial, SphereGeometry } from "three";
import { TOY_COLORS } from "./palette";

// 지평선에서 이 높이 비율까지 위 하늘색으로 바뀜
const BLEND_UP_TO = 0.45;

/** 안쪽에서 보는 큰 구. 위는 진한 하늘색, 지평선 아래는 옅은 하늘색. geometry와 재질은 부르는 쪽이 해제 */
export function createSkyDome(radius: number): Mesh {
  const geometry = new SphereGeometry(radius, 24, 16);
  const position = geometry.getAttribute("position");
  const colors = new Float32Array(position.count * 3);
  const top = new Color(TOY_COLORS.skyTop);
  const horizon = new Color(TOY_COLORS.skyHorizon);
  const color = new Color();
  for (let k = 0; k < position.count; k++) {
    const t = Math.min(1, Math.max(0, position.getY(k) / radius / BLEND_UP_TO));
    color.lerpColors(horizon, top, t * t * (3 - 2 * t));
    colors.set([color.r, color.g, color.b], k * 3);
  }
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  // 톤매핑을 거치지 않아 색표 값이 그대로 보임
  const material = new MeshBasicMaterial({ vertexColors: true, side: BackSide, depthWrite: false, toneMapped: false });
  const dome = new Mesh(geometry, material);
  dome.raycast = () => {};
  dome.renderOrder = -1;
  return dome;
}
