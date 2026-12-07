import {
  AmbientLight,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  NeutralToneMapping,
  VSMShadowMap,
  PMREMGenerator,
  PointLight,
  SRGBColorSpace,
  type Object3D,
  type Scene,
  type WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

export type LightMood = "OUTDOOR" | "INDOOR";

type Mood = {
  environment: number;
  // 만화 명암 재질은 환경광을 쓰지 않으므로 그 몫을 따뜻한 고른 빛으로 채움
  ambient: number;
  fill: number;
  sun: number;
  // 밝은 바닥에서 되비쳐 천장처럼 아래를 향한 면을 밝히는 빛
  bounce: number;
  // 장소 가운데에서 빛이 오는 쪽. 높이 약 60~70도라 그림자가 물건 가까이 짧게 고임
  from: [number, number, number];
  // 그림자를 받는 범위의 반폭. 장소 바닥과 건물 높이를 덮어야 함
  reach: number;
};

const MOODS: Record<LightMood, Mood> = {
  OUTDOOR: { environment: 0.45, ambient: 1.1, fill: 1.1, sun: 1.9, bounce: 0, from: [-7, 22, 9], reach: 17 },
  INDOOR: { environment: 0.5, ambient: 1.35, fill: 0.95, sun: 1.6, bounce: 1.1, from: [6, 20, 4], reach: 14 },
};

const LIGHT_COLOR = 0xffffff;
// 따뜻한 바닥에서 되비친 빛. 차가운 색이면 아래를 향한 면이 회청색으로 가라앉음
const FILL_GROUND = 0xe9dccb;
const AMBIENT_COLOR = 0xfff1e2;
// 휴대폰 부담 때문에 1024. 한 칸이 약 3cm라 radius로 가장자리를 흐려 거친 계단을 감춤
const SHADOW_MAP_SIZE = 1024;
const SHADOW_RADIUS = 4;
const ENVIRONMENT_BLUR = 0.04;

// 성당 연출이 자리와 세기를 정하는 촛불 빛
export type Lighting = { setMood: (mood: LightMood) => void; candle: PointLight; dispose: () => void };

// 환경광 텍스처를 만드는 데 휴대폰에서 수십 ms가 걸려 무대마다 한 번만 만들고 장소가 바뀌면 세기와 방향만 바꿈
export function createLighting(scene: Scene, renderer: WebGLRenderer): Lighting {
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = VSMShadowMap;

  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environmentMap = pmrem.fromScene(room, ENVIRONMENT_BLUR);
  room.dispose();
  pmrem.dispose();
  scene.environment = environmentMap.texture;

  const fill = new HemisphereLight(LIGHT_COLOR, FILL_GROUND);
  const ambient = new AmbientLight(AMBIENT_COLOR, 0);
  const sun = new DirectionalLight(LIGHT_COLOR);
  sun.castShadow = true;
  const { shadow } = sun;
  shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
  shadow.radius = SHADOW_RADIUS;
  shadow.blurSamples = 8;
  // 흐린 그림자(VSM)는 겉면 얼룩이 적어 조금만 띄움. 많이 띄우면 발밑 그림자가 발에서 떨어짐
  shadow.bias = -0.0005;
  shadow.normalBias = 0.02;
  // 빛 개수가 바뀌면 셰이더를 다시 만들므로 바깥에서도 세기 0으로 둠. 아래 촛불 빛도 같음
  const bounce = new DirectionalLight(LIGHT_COLOR, 0);
  bounce.position.set(0, -1, 0.4);
  const candle = new PointLight(LIGHT_COLOR, 0);
  scene.add(fill, ambient, sun, sun.target, bounce, candle);

  const setMood = (mood: LightMood) => {
    const { environment, ambient: ambientStrength, fill: fillStrength, sun: strength, bounce: bounceStrength, from, reach } = MOODS[mood];
    scene.environmentIntensity = environment;
    ambient.intensity = ambientStrength;
    fill.intensity = fillStrength;
    bounce.intensity = bounceStrength;
    sun.intensity = strength;
    sun.position.set(...from);
    Object.assign(shadow.camera, {
      left: -reach,
      right: reach,
      top: reach,
      bottom: -reach,
      near: 1,
      far: sun.position.length() + reach * 2,
    });
    shadow.camera.updateProjectionMatrix();
    shadow.needsUpdate = true;
  };

  return {
    setMood,
    candle,
    dispose: () => {
      scene.remove(fill, ambient, sun, sun.target, bounce, candle);
      candle.dispose();
      if (scene.environment === environmentMap.texture) scene.environment = null;
      environmentMap.dispose();
      sun.dispose();
      bounce.dispose();
      fill.dispose();
      ambient.dispose();
    },
  };
}

export function castShadows(object: Object3D): void {
  object.traverse((node) => {
    if (node instanceof Mesh) node.castShadow = true;
  });
}

export function receiveShadows(object: Object3D): void {
  object.traverse((node) => {
    if (node instanceof Mesh) node.receiveShadow = true;
  });
}
