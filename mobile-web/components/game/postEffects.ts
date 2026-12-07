import {
  DepthTexture,
  HalfFloatType,
  Vector2,
  WebGLRenderTarget,
  type Camera,
  type Scene,
  type WebGLRenderer,
} from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { FXAAPass } from "three/examples/jsm/postprocessing/FXAAPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { Pass } from "three/examples/jsm/postprocessing/Pass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import type { Effects } from "@/game/renderQuality";

// 밝은 불빛(GLOW 재질)만 번지도록 문턱을 빛을 받는 흰 벽(약 1.4)보다 위에 둠
export const BLOOM = { strength: 0.3, radius: 0.4, threshold: 1.7 };
// 구석 그늘. 장난감 크기(사람 1.2m)에 맞춘 반경
const AO = { radius: 0.2, distanceExponent: 1.4, thickness: 1, scale: 1, samples: 16, blend: 0.5 };
// 반 해상도 그늘의 점무늬를 넓게 고르게 펴서 얼룩이 되지 않게 함
const AO_DENOISE = { radius: 16, rings: 4, samples: 24, lumaPhi: 20, depthPhi: 4, normalPhi: 6 };
// 화면 위쪽 이 높이부터 위로 갈수록 흐림. 탑 꼭대기 십자가와 장미창이 이보다 아래라 또렷함
const MINIATURE = { from: 0.9, blur: 1.4 };

// 따뜻하고 부드러운 색. 톤매핑 전 선형 색에 적용
const GradeShader = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    void main() {
      vec4 color = texture2D(tDiffuse, vUv);
      float gray = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));
      vec3 graded = mix(vec3(gray), color.rgb, 1.08) * vec3(1.03, 1.0, 0.95);
      // 가장 어두운 곳을 살짝 들어 그늘이 검게 꺼지지 않음
      graded = graded + vec3(0.018, 0.014, 0.022) * (1.0 - smoothstep(0.0, 0.25, gray));
      gl_FragColor = vec4(graded, color.a);
    }`,
};

const MiniatureShader = {
  uniforms: { tDiffuse: { value: null }, step: { value: new Vector2() }, from: { value: MINIATURE.from } },
  vertexShader: GradeShader.vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 step;
    uniform float from;
    varying vec2 vUv;
    void main() {
      vec2 d = step * smoothstep(from, 1.0, vUv.y);
      vec4 sum = texture2D(tDiffuse, vUv) * 0.2270;
      sum += (texture2D(tDiffuse, vUv + d * 1.3846) + texture2D(tDiffuse, vUv - d * 1.3846)) * 0.3162;
      sum += (texture2D(tDiffuse, vUv + d * 3.2308) + texture2D(tDiffuse, vUv - d * 3.2308)) * 0.0703;
      gl_FragColor = sum;
    }`,
};

// 장면을 그리며 깊이까지 남김. 구석 그늘이 이 깊이로 면 방향을 짐작해 장면을 한 번 더 그리지 않음
class SceneDepthPass extends Pass {
  calls = 0;

  constructor(
    private readonly scene: Scene,
    private readonly camera: Camera,
    private readonly ao: GTAOPass,
  ) {
    super();
    this.needsSwap = false;
  }

  render(renderer: WebGLRenderer, _writeBuffer: WebGLRenderTarget, readBuffer: WebGLRenderTarget) {
    const before = renderer.info.render.calls;
    renderer.setRenderTarget(readBuffer);
    renderer.render(this.scene, this.camera);
    this.calls = renderer.info.render.calls - before;
    const depth = readBuffer.depthTexture;
    this.ao.gtaoMaterial.uniforms.tDepth.value = depth;
    this.ao.pdMaterial.uniforms.tDepth.value = depth;
  }
}

export type PostEffects = {
  apply: (effects: Effects) => void;
  setSize: (width: number, height: number, pixelRatio: number) => void;
  render: () => void;
  // 직전 프레임 장면을 그린 호출 수. 나머지는 후처리 몫
  sceneCalls: () => number;
  dispose: () => void;
};

export function createPostEffects(renderer: WebGLRenderer, scene: Scene, camera: Camera): PostEffects {
  const depthTexture = new DepthTexture(1, 1);
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthTexture });
  const composer = new EffectComposer(renderer, target);
  // 앞뒤 버퍼가 따로 깊이를 가져야 그늘 패스가 읽는 깊이와 쓰는 버퍼가 겹치지 않음
  composer.renderTarget2.depthTexture = new DepthTexture(1, 1);

  // 깊이를 넘겨 법선 타깃을 만들지 않음. 면 방향은 깊이로 짐작함
  const ao = new GTAOPass(scene, camera, 1, 1, { depthTexture });
  ao.updateGtaoMaterial({
    radius: AO.radius,
    distanceExponent: AO.distanceExponent,
    thickness: AO.thickness,
    scale: AO.scale,
    samples: AO.samples,
  });
  ao.updatePdMaterial(AO_DENOISE);
  ao.blendIntensity = AO.blend;
  const scenePass = new SceneDepthPass(scene, camera, ao);
  const bloom = new UnrealBloomPass(new Vector2(1, 1), BLOOM.strength, BLOOM.radius, BLOOM.threshold);
  const miniatureX = new ShaderPass(MiniatureShader);
  const miniatureY = new ShaderPass(MiniatureShader);
  const grade = new ShaderPass(GradeShader);
  const output = new OutputPass();
  const smooth = new FXAAPass();
  for (const pass of [scenePass, ao, bloom, miniatureX, miniatureY, grade, output, smooth]) composer.addPass(pass);

  let effects: Effects | null = null;
  const size = { width: 1, height: 1, pixelRatio: 1 };
  const resizeScaled = () => {
    const { width, height, pixelRatio } = size;
    const w = width * pixelRatio;
    const h = height * pixelRatio;
    ao.setSize(Math.max(1, Math.round(w * (effects?.ao || 0.5))), Math.max(1, Math.round(h * (effects?.ao || 0.5))));
    bloom.setSize(Math.max(1, Math.round(w * (effects?.bloom || 0.5) * 2)), Math.max(1, Math.round(h * (effects?.bloom || 0.5) * 2)));
    miniatureX.uniforms.step.value.set(MINIATURE.blur / w, 0);
    miniatureY.uniforms.step.value.set(0, MINIATURE.blur / h);
  };

  return {
    apply: (next) => {
      const sizeChanged = effects?.ao !== next.ao || effects?.bloom !== next.bloom;
      effects = next;
      ao.enabled = next.ao > 0;
      bloom.enabled = next.bloom > 0;
      miniatureX.enabled = next.miniature;
      miniatureY.enabled = next.miniature;
      if (sizeChanged) resizeScaled();
    },
    setSize: (width, height, pixelRatio) => {
      Object.assign(size, { width, height, pixelRatio });
      composer.setPixelRatio(pixelRatio);
      composer.setSize(width, height);
      resizeScaled();
    },
    render: () => composer.render(),
    sceneCalls: () => scenePass.calls,
    dispose: () => {
      for (const pass of [ao, bloom, miniatureX, miniatureY, grade, output, smooth]) pass.dispose();
      composer.renderTarget1.depthTexture?.dispose();
      composer.renderTarget2.depthTexture?.dispose();
      composer.dispose();
    },
  };
}
