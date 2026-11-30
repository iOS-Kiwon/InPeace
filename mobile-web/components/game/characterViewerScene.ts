import { Color, PerspectiveCamera, Scene, Vector3, WebGLRenderer, type Mesh } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { PLAYER_LOOK, PRIEST_LOOK, READER_LOOK, type Look } from "@/game/art/looks";
import { GESTURE_KEYFRAMES, handAt, type BodySpot, type GestureKind } from "@/game/massScript";
import type { Gait } from "@/game/session";
import { createCharacterView, type CharacterView } from "./characterView";
import { createLighting } from "./lighting";
import { TOY_COLORS } from "./palette";
import { disposeToyMaterials, roundedBox } from "./toyKit";

export type ViewerRole = "PLAYER" | "PRIEST" | "READER";
export type ViewerMotion = "IDLE" | "WALK" | "RUN" | GestureKind;
export type ViewerAngle = "WHOLE" | "RIGHT_SHOULDER" | "LEFT_SHOULDER" | "BACK";

export type ViewerScene = {
  setRole: (role: ViewerRole) => void;
  setSit: (sit: boolean) => void;
  setMotion: (motion: ViewerMotion) => void;
  setPaused: (paused: boolean) => void;
  // 짚는 단계로 건너뛰고 멈춤. step은 1(다음) 또는 -1(이전)
  stepStage: (step: number) => void;
  setAngle: (angle: ViewerAngle) => void;
  // 지금 손이 가는 곳. 동작이 없으면 null
  stageOf: () => { from: BodySpot; to: BodySpot; seconds: number } | null;
  dispose: () => void;
};

const LOOKS: Record<ViewerRole, Look> = { PLAYER: PLAYER_LOOK, PRIEST: PRIEST_LOOK, READER: READER_LOOK };
const MAX_PIXEL_RATIO = 2;
// 동작이 끝나고 다시 시작하기 전 쉬는 시간
const GESTURE_PAUSE_SECONDS = 0.8;
// 앞 +z를 보는 캐릭터의 오른쪽은 -x
const ANGLES: Record<ViewerAngle, { eye: [number, number, number]; target: [number, number, number] }> = {
  WHOLE: { eye: [0.9, 1.1, 2.6], target: [0, 0.6, 0] },
  RIGHT_SHOULDER: { eye: [-1.6, 1.0, 1.2], target: [-0.15, 0.62, 0.05] },
  LEFT_SHOULDER: { eye: [1.6, 1.0, 1.2], target: [0.15, 0.62, 0.05] },
  BACK: { eye: [-0.5, 1.2, -1.4], target: [0, 0.62, 0] },
};
const FACING = { x: 0, z: 1 };
const ORIGIN = { x: 0, z: 0 };

// 단계마다 손이 머무는 가운데 시각
function holdTimes(kind: GestureKind): number[] {
  const frames = GESTURE_KEYFRAMES[kind];
  const times: number[] = [];
  frames.forEach((frame, i) => {
    if (frame.spot === "REST") return;
    const next = frames[i + 1];
    if (next?.spot === frame.spot) times.push((frame.at + next.at) / 2);
    else if (frames[i - 1]?.spot !== frame.spot) times.push(frame.at);
  });
  return times;
}

export function createViewerScene(container: HTMLElement): ViewerScene {
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
  container.appendChild(renderer.domElement);
  renderer.domElement.style.touchAction = "none";

  const scene = new Scene();
  scene.background = new Color(TOY_COLORS.sky);
  const lighting = createLighting(scene, renderer);
  lighting.setMood("OUTDOOR");
  const floor = roundedBox("ground", [6, 0.2, 6], [0, -0.1, 0], { radius: 0.05 });
  floor.receiveShadow = true;
  const pew: Mesh[] = [
    roundedBox("trunk", [1.2, 0.15, 0.56], [0, 0.075, 0.07], { radius: 0.02 }),
    roundedBox("trunk", [1.2, 0.5, 0.14], [0, 0.25, -0.28], { radius: 0.02 }),
  ];
  scene.add(floor, ...pew);

  const camera = new PerspectiveCamera(35, 1, 0.02, 50);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.minDistance = 0.3;
  controls.maxDistance = 6;

  let view: CharacterView | null = null;
  let role: ViewerRole = "PLAYER";
  let sit = false;
  let motion: ViewerMotion = "IDLE";
  let paused = false;
  let seconds = 0;

  const isGesture = (each: ViewerMotion): each is GestureKind => each in GESTURE_KEYFRAMES;
  const cycleOf = (kind: GestureKind) => GESTURE_KEYFRAMES[kind].at(-1)!.at + GESTURE_PAUSE_SECONDS;

  const rebuild = () => {
    view?.dispose();
    view = createCharacterView(LOOKS[role]);
    view.snapPose(ORIGIN, FACING);
    scene.add(view.group);
  };

  const setAngle = (angle: ViewerAngle) => {
    const { eye, target } = ANGLES[angle];
    camera.position.set(...eye);
    controls.target.copy(new Vector3(...target));
    controls.update();
  };

  const resize = () => {
    const { clientWidth, clientHeight } = container;
    renderer.setSize(clientWidth, clientHeight);
    camera.aspect = clientWidth / Math.max(1, clientHeight);
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(container);

  let last = performance.now();
  let frame = 0;
  const tick = (now: number) => {
    const delta = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (view) {
      if (!paused) seconds += delta;
      const gait: Gait = motion === "WALK" || motion === "RUN" ? motion : "IDLE";
      // 동작은 시연처럼 손이 쉬는 자리에서 시작해 되풀이함
      const gesture = isGesture(motion) ? { kind: motion, seconds: seconds % cycleOf(motion) } : null;
      view.setPose(ORIGIN, FACING, gait, sit ? 1 : 0, gesture);
      view.animate(delta);
    }
    for (const each of pew) each.visible = sit;
    controls.update();
    renderer.render(scene, camera);
    frame = requestAnimationFrame(tick);
  };

  rebuild();
  resize();
  setAngle("WHOLE");
  frame = requestAnimationFrame(tick);

  return {
    setRole: (next) => {
      role = next;
      rebuild();
    },
    setSit: (next) => {
      sit = next;
    },
    setMotion: (next) => {
      motion = next;
      seconds = 0;
    },
    setPaused: (next) => {
      paused = next;
    },
    stepStage: (step) => {
      if (!isGesture(motion)) return;
      const times = holdTimes(motion);
      const now = seconds % cycleOf(motion);
      const next =
        step > 0
          ? (times.find((time) => time > now + 1e-3) ?? times[0])
          : ([...times].reverse().find((time) => time < now - 1e-3) ?? times[times.length - 1]);
      seconds = next;
      paused = true;
    },
    setAngle,
    stageOf: () => {
      if (!isGesture(motion)) return null;
      const now = seconds % cycleOf(motion);
      return { ...handAt(motion, now), seconds: now };
    },
    dispose: () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      view?.dispose();
      lighting.dispose();
      for (const mesh of [floor, ...pew]) mesh.geometry.dispose();
      disposeToyMaterials();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
