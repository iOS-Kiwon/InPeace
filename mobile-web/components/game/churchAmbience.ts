import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  Points,
  ShaderMaterial,
  Vector3,
  type PointLight,
} from "three";
import { CHURCH_ROOM } from "@/game/art/churchLayout";
import { WINDOW_ROWS } from "@/game/art/courtyardLayout";
import { candleFlames, sanctuaryFlame } from "@/game/art/liturgyKit";
import type { Effects } from "@/game/renderQuality";
import type { PlaceMap } from "@/game/worldMap";

// 줄기, 웅덩이, 빛 무리, 촛불 빛, 먼지 세기에 함께 곱하는 배율. 성당 빛 연출 전체를 한 번에 조절
export const AMBIENCE_GAIN = 1;

// 해가 드는 동쪽(+x) 위 줄 창에서 서쪽 아래로. 실제 해보다 눕혀 줄기가 길게 보이고, 남쪽으로 살짝 틀어 제대를 비껴감
// 바닥에 닿는 자리가 중앙 통로 오른쪽 가장자리라 신자석에 가리지 않고 빛 웅덩이가 보임
// 판은 선 사람 머리보다 높은 곳에서 끝나 신자 얼굴을 바래게 하거나 제대로 가는 시선을 가로지르지 않음. 바닥에는 웅덩이만 남음
const SHAFT = {
  above: 1.9,
  direction: new Vector3(-1, -0.7, 0.16).normalize(),
  spread: 1.25,
  // 창틀 안쪽 유리 크기에 맞춘 비율
  inset: 0.92,
  strength: 1.3,
  pool: 0.7,
  color: 0xffdca6,
};
const DUST = { count: 90, size: 0.09, drift: 0.18, strength: 1, color: 0xfff0d2 };
// 불꽃 둘레 빛 무리 지름(m)
const HALO = {
  candle: { size: 0.6, color: 0xffa451, strength: 0.22 },
  lamp: { size: 0.6, color: 0xff3a24, strength: 0.45 },
};
// 제대 앞면을 주황으로 물들이지 않을 만큼만. 촛불 줄 바로 위라 앞면에는 비스듬히 닿음
const CANDLE_LIGHT = { intensity: 1.3, color: 0xffb36b, distance: 3.5, decay: 1.5, height: 0.35 };

export type ChurchAmbience = {
  group: Group;
  animate: (deltaSeconds: number) => void;
  apply: (effects: Effects) => void;
  // 그리기 버퍼 높이(픽셀). 점 크기를 미터 단위로 맞추는 데 씀
  setViewHeight: (pixels: number) => void;
  dispose: () => void;
};

type Box = { center: Vector3; halfHeight: number; halfWidth: number };

// 동쪽 벽 위 줄 창 유리. z축이 창 폭 방향
// 제대 둘레 창은 빼서 사제석과 제대가 빛에 바래지 않게
export function shaftWindows(map: PlaceMap): Box[] {
  const { windows, window } = CHURCH_ROOM;
  const top = WINDOW_ROWS[WINDOW_ROWS.length - 1];
  const altar = map.props.find((prop) => prop.kind === "ALTAR");
  const nave = windows.filter((z) => !altar || z > altar.center.z + altar.size.z / 2 + window.width);
  return nave.map((z) => ({
    center: new Vector3(map.floor.maxX - 0.08, top, z),
    halfHeight: (window.height / 2) * SHAFT.inset,
    halfWidth: (window.width / 2) * SHAFT.inset,
  }));
}

// 창에서 바닥까지 줄기 가운데 선 길이
function floorLength({ center }: Box): number {
  return center.y / -SHAFT.direction.y;
}

// 판이 끝나는 길이. 벌어진 단면 아래 끝이 above 높이에 닿는 곳
function sheetLength({ center, halfHeight }: Box): number {
  return (center.y - halfHeight * SHAFT.spread - SHAFT.above) / -SHAFT.direction.y;
}

// 창마다 위·아래·양옆 네 장의 반투명 판과 바닥에 닿는 빛 웅덩이 한 장
// 판: fade는 창에서 1, 판 끝에서 0. across는 판 가로 0~1. 웅덩이: pool 1, fade·across는 판 안 좌표 0~1
function shaftGeometry(boxes: Box[]): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const fades: number[] = [];
  const across: number[] = [];
  const pools: number[] = [];
  const push = (quad: ReadonlyArray<readonly [Vector3, number, number]>, pool: number) => {
    const normal = new Vector3().subVectors(quad[1][0], quad[0][0]).cross(new Vector3().subVectors(quad[3][0], quad[0][0])).normalize();
    for (const index of [0, 1, 2, 0, 2, 3]) {
      const [point, fade, side] = quad[index];
      positions.push(point.x, point.y, point.z);
      normals.push(normal.x, normal.y, normal.z);
      fades.push(fade);
      across.push(side);
      pools.push(pool);
    }
  };
  for (const box of boxes) {
    const { center, halfHeight, halfWidth } = box;
    const end = SHAFT.direction.clone().multiplyScalar(sheetLength(box));
    const corner = (y: number, z: number, far: boolean) => {
      const scale = far ? SHAFT.spread : 1;
      return new Vector3(0, y * halfHeight * scale, z * halfWidth * scale).add(center).add(far ? end : new Vector3());
    };
    const sides: Array<[[number, number], [number, number]]> = [
      [[1, -1], [1, 1]],
      [[-1, -1], [-1, 1]],
      [[-1, 1], [1, 1]],
      [[-1, -1], [1, -1]],
    ];
    for (const [a, b] of sides) {
      push([[corner(...a, false), 1, 0], [corner(...b, false), 1, 1], [corner(...b, true), 0, 1], [corner(...a, true), 0, 0]], 0);
    }
    // 줄기 단면을 바닥에 비춘 길쭉한 자리
    const hit = SHAFT.direction.clone().multiplyScalar(floorLength(box)).add(center).setY(0.015);
    const alongX = (halfHeight * SHAFT.spread * Math.abs(SHAFT.direction.x)) / Math.abs(SHAFT.direction.y) + 0.15;
    const alongZ = halfWidth * SHAFT.spread + 0.1;
    const at = (x: number, z: number) => new Vector3(hit.x + x * alongX, hit.y, hit.z + z * alongZ);
    push([[at(-1, -1), 0, 0], [at(-1, 1), 0, 1], [at(1, 1), 1, 1], [at(1, -1), 1, 0]], 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  geometry.setAttribute("fade", new Float32BufferAttribute(fades, 1));
  geometry.setAttribute("across", new Float32BufferAttribute(across, 1));
  geometry.setAttribute("pool", new Float32BufferAttribute(pools, 1));
  return geometry;
}

const shaftMaterial = () =>
  new ShaderMaterial({
    uniforms: {
      color: { value: new Color(SHAFT.color) },
      strength: { value: SHAFT.strength * AMBIENCE_GAIN },
      poolStrength: { value: SHAFT.pool * AMBIENCE_GAIN },
    },
    vertexShader: /* glsl */ `
      attribute float fade;
      attribute float across;
      attribute float pool;
      varying float vFade;
      varying float vAcross;
      varying float vPool;
      varying float vDistance;
      varying float vFacing;
      void main() {
        vFade = fade;
        vAcross = across;
        vPool = pool;
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vDistance = -view.z;
        vFacing = abs(dot(normalize(normalMatrix * normal), normalize(-view.xyz)));
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 color;
      uniform float strength;
      uniform float poolStrength;
      varying float vFade;
      varying float vAcross;
      varying float vPool;
      varying float vDistance;
      varying float vFacing;
      void main() {
        if (vPool > 0.5) {
          float r = length(vec2(vAcross, vFade) * 2.0 - 1.0);
          gl_FragColor = vec4(color, poolStrength * (1.0 - smoothstep(0.25, 1.0, r)));
          return;
        }
        // 판을 비스듬히 보면 판 끝이 밝은 선으로 모이므로 정면일수록 진하게
        float edge = sin(3.14159 * vAcross) * smoothstep(0.05, 0.6, vFacing);
        // 앉은 자리 바로 옆을 지나는 줄기가 제대를 뿌옇게 덮지 않게 가까울수록 옅게
        float near = smoothstep(1.5, 5.0, vDistance);
        float along = pow(vFade, 0.8);
        gl_FragColor = vec4(color, strength * along * edge * near);
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  });

// 같은 배치가 나오도록 고정 씨앗
function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function dustGeometry(boxes: Box[]): BufferGeometry {
  const random = seeded(7);
  const positions: number[] = [];
  const fades: number[] = [];
  const phases: number[] = [];
  for (let i = 0; i < DUST.count; i++) {
    const box = boxes[i % boxes.length];
    const { center, halfHeight, halfWidth } = box;
    const along = 0.08 + random() * 0.75;
    const scale = 1 + (SHAFT.spread - 1) * along;
    const point = SHAFT.direction
      .clone()
      .multiplyScalar(along * sheetLength(box))
      .add(center)
      .add(new Vector3(0, (random() * 2 - 1) * halfHeight * scale * 0.8, (random() * 2 - 1) * halfWidth * scale * 0.8));
    positions.push(point.x, point.y, point.z);
    fades.push(1 - along);
    phases.push(random() * 6.283, random() * 6.283);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("fade", new Float32BufferAttribute(fades, 1));
  geometry.setAttribute("phase", new Float32BufferAttribute(phases, 2));
  return geometry;
}

const POINT_SIZE = /* glsl */ `
  uniform float viewHeight;
  uniform float maxPointPixels;
  float pointPixels(float size, vec4 view) {
    return min(maxPointPixels, size * projectionMatrix[1][1] * viewHeight * 0.5 / max(0.05, -view.z));
  }`;

const dustMaterial = () =>
  new ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      viewHeight: { value: 1 },
      maxPointPixels: { value: 64 },
      color: { value: new Color(DUST.color) },
      strength: { value: DUST.strength * AMBIENCE_GAIN },
    },
    vertexShader: /* glsl */ `
      uniform float time;
      attribute float fade;
      attribute vec2 phase;
      varying float vAlpha;
      ${POINT_SIZE}
      void main() {
        vec3 drift = vec3(sin(time * 0.21 + phase.x), sin(time * 0.15 + phase.y), cos(time * 0.18 + phase.x * 1.7)) * ${DUST.drift.toFixed(3)};
        vec4 view = modelViewMatrix * vec4(position + drift, 1.0);
        vAlpha = pow(fade, 1.2) * (0.55 + 0.45 * sin(time * 1.3 + phase.y * 3.0));
        gl_PointSize = max(1.5, pointPixels(${DUST.size.toFixed(3)}, view));
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 color;
      uniform float strength;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(color, strength * vAlpha * smoothstep(1.0, 0.2, d));
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });

export type Glow = { kind: "CANDLE" | "LAMP"; at: Vector3; size: number; color: Color; strength: number };

// 제대 촛불과 감실등 불꽃 자리. 소품 바닥 가운데 기준 좌표를 장소 좌표로 옮김
export function churchGlows(map: PlaceMap): Glow[] {
  const glows: Glow[] = [];
  const altar = map.props.find((prop) => prop.kind === "ALTAR");
  if (altar) {
    for (const [x, y, z] of candleFlames(altar.size.x, altar.size.z, altar.height)) {
      glows.push({ kind: "CANDLE", at: new Vector3(altar.center.x + x, y, altar.center.z + z), size: HALO.candle.size, color: new Color(HALO.candle.color), strength: HALO.candle.strength });
    }
  }
  const tabernacle = map.props.find((prop) => prop.kind === "TABERNACLE");
  if (tabernacle) {
    const [x, y, z] = sanctuaryFlame();
    glows.push({ kind: "LAMP", at: new Vector3(tabernacle.center.x + x, y, tabernacle.center.z + z), size: HALO.lamp.size, color: new Color(HALO.lamp.color), strength: HALO.lamp.strength });
  }
  return glows;
}

function haloGeometry(glows: Glow[]): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(glows.flatMap(({ at }) => [at.x, at.y, at.z]), 3));
  geometry.setAttribute("color", new Float32BufferAttribute(glows.flatMap(({ color, strength }) => [color.r * strength * AMBIENCE_GAIN, color.g * strength * AMBIENCE_GAIN, color.b * strength * AMBIENCE_GAIN]), 3));
  geometry.setAttribute("size", new Float32BufferAttribute(glows.map(({ size }) => size), 1));
  geometry.setAttribute("phase", new Float32BufferAttribute(glows.map((_, i) => i * 2.39), 1));
  return geometry;
}

const haloMaterial = () =>
  new ShaderMaterial({
    uniforms: { time: { value: 0 }, viewHeight: { value: 1 }, maxPointPixels: { value: 64 } },
    vertexShader: /* glsl */ `
      uniform float time;
      attribute vec3 color;
      attribute float size;
      attribute float phase;
      varying vec3 vColor;
      ${POINT_SIZE}
      void main() {
        float flicker = 1.0 + 0.07 * sin(time * 8.7 + phase) + 0.05 * sin(time * 21.3 + phase * 1.7);
        vColor = color * flicker;
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        // 불꽃 바로 아래 초 몸통에 가려 반쪽만 보이지 않게 카메라 쪽으로 당김
        view.z += 0.15;
        gl_PointSize = pointPixels(size * flicker, view);
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        // 바깥은 빨리 옅어지고, 촛대 셋이 겹쳐도 합이 빛 번짐 문턱을 넘지 않을 세기
        float glow = pow(max(0.0, 1.0 - d), 3.5) + 0.5 * smoothstep(0.1, 0.0, d);
        gl_FragColor = vec4(vColor * glow, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });

const noRaycast = () => {};

// 성당 안에만 더하는 빛 연출. 장소 그림(placeView) 밖에 두어 탭·비침·길찾기·그림자에 끼지 않음
// glow는 무대가 늘 두는 촛불 빛. 빛 개수를 바꾸지 않으려고 세기만 켜고 끔
// maxPointPixels는 GPU가 그릴 수 있는 점 크기 상한(ALIASED_POINT_SIZE_RANGE). 넘으면 GPU마다 다르게 잘림
export function createChurchAmbience(map: PlaceMap, glow: PointLight, maxPointPixels = 64): ChurchAmbience {
  const group = new Group();
  const windows = shaftWindows(map);
  const shafts = new Mesh(shaftGeometry(windows), shaftMaterial());
  const dust = new Points(dustGeometry(windows), dustMaterial());
  const glows = churchGlows(map);
  const halos = new Points(haloGeometry(glows), haloMaterial());
  for (const object of [shafts, dust, halos]) {
    object.raycast = noRaycast;
    object.castShadow = false;
    object.receiveShadow = false;
    object.frustumCulled = false;
  }
  group.add(shafts, dust, halos);
  dust.material.uniforms.maxPointPixels.value = maxPointPixels;
  halos.material.uniforms.maxPointPixels.value = maxPointPixels;

  const candles = glows.filter(({ kind }) => kind === "CANDLE");
  const lightAt = candles.reduce((sum, { at }) => sum.add(at), new Vector3()).divideScalar(Math.max(1, candles.length));
  glow.position.copy(lightAt).add(new Vector3(0, CANDLE_LIGHT.height, 0));
  glow.color.set(CANDLE_LIGHT.color);
  glow.distance = CANDLE_LIGHT.distance;
  glow.decay = CANDLE_LIGHT.decay;
  const candleIntensity = CANDLE_LIGHT.intensity * AMBIENCE_GAIN;
  glow.intensity = candles.length > 0 ? candleIntensity : 0;

  let time = 0;
  return {
    group,
    animate: (deltaSeconds) => {
      time += deltaSeconds;
      dust.material.uniforms.time.value = time;
      halos.material.uniforms.time.value = time;
      if (candles.length > 0) glow.intensity = candleIntensity * (1 + 0.06 * Math.sin(time * 8.7) + 0.04 * Math.sin(time * 21.3));
    },
    apply: (effects) => {
      shafts.visible = effects.shafts;
      dust.visible = effects.shafts && effects.dust;
    },
    setViewHeight: (pixels) => {
      dust.material.uniforms.viewHeight.value = pixels;
      halos.material.uniforms.viewHeight.value = pixels;
    },
    dispose: () => {
      glow.intensity = 0;
      for (const object of [shafts, dust, halos]) {
        object.geometry.dispose();
        object.material.dispose();
      }
      group.removeFromParent();
    },
  };
}
