import { DoubleSide, Mesh, MeshBasicMaterial, PointLight, Points, Raycaster, Vector3, type Object3D } from "three";
import { SEATED_EYE_HEIGHT, STANDING_EYE_HEIGHT } from "@/game/bodyScale";
import { pewStandSpot } from "@/game/massStaging";
import { describe, expect, it } from "vitest";
import { QUALITY_LEVELS } from "@/game/renderQuality";
import { WORLD } from "@/game/worldMap";
import { churchGlows, createChurchAmbience, shaftWindows } from "./churchAmbience";
import { createPlaceView } from "./placeView";

const drawn = (group: Object3D) => {
  const found: Array<Mesh | Points> = [];
  group.traverse((node) => {
    if (node instanceof Mesh || node instanceof Points) found.push(node);
  });
  return found;
};

describe("성당 빛 연출", () => {
  it("장소 그림 밖에 있어 탭·비침 후보에 끼지 않고, 장소 지도(길찾기)를 바꾸지 않음", () => {
    const before = JSON.stringify(WORLD.CHURCH);
    const church = createPlaceView(WORLD.CHURCH);
    const ambience = createChurchAmbience(WORLD.CHURCH, new PointLight());
    expect(JSON.stringify(WORLD.CHURCH)).toBe(before);
    const inPlace = new Set<Object3D>();
    church.group.traverse((node) => inPlace.add(node));
    for (const object of drawn(ambience.group)) {
      expect(inPlace.has(object)).toBe(false);
      expect(church.seeThroughCandidates).not.toContain(object);
      expect(object.userData.propId).toBeUndefined();
    }
    church.dispose();
    ambience.dispose();
  });

  it("그림자를 만들거나 받지 않고 광선에 맞지 않음", () => {
    const ambience = createChurchAmbience(WORLD.CHURCH, new PointLight());
    const objects = drawn(ambience.group);
    expect(objects.length).toBe(3);
    const ray = new Raycaster();
    for (const object of objects) {
      expect(object.castShadow).toBe(false);
      expect(object.receiveShadow).toBe(false);
      const hits: unknown[] = [];
      for (const window of shaftWindows(WORLD.CHURCH)) {
        ray.set(new Vector3(0, window.center.y, window.center.z), new Vector3(1, 0, 0));
        object.raycast(ray, hits as never);
      }
      expect(hits).toEqual([]);
    }
    ambience.dispose();
  });

  it("햇살 줄기와 먼지는 화질 단계를 따르고 먼지가 먼저 꺼짐", () => {
    const ambience = createChurchAmbience(WORLD.CHURCH, new PointLight());
    const [shafts, dust] = drawn(ambience.group);
    const shown = QUALITY_LEVELS.map((effects) => {
      ambience.apply(effects);
      return [shafts.visible, dust.visible];
    });
    expect(shown[0]).toEqual([true, true]);
    expect(shown[1]).toEqual([true, false]);
    expect(shown[shown.length - 1]).toEqual([false, false]);
    ambience.dispose();
  });

  it("빛 무리는 제대 촛불 여섯과 감실등 하나", () => {
    const glows = churchGlows(WORLD.CHURCH);
    expect(glows.filter(({ kind }) => kind === "CANDLE")).toHaveLength(6);
    expect(glows.filter(({ kind }) => kind === "LAMP")).toHaveLength(1);
    const altar = WORLD.CHURCH.props.find((prop) => prop.kind === "ALTAR")!;
    for (const { kind, at } of glows) {
      if (kind === "CANDLE") expect(at.y).toBeGreaterThan(altar.height);
    }
  });

  it("촛불 빛은 성당에 있는 동안만 켜짐", () => {
    const light = new PointLight();
    light.intensity = 0;
    const ambience = createChurchAmbience(WORLD.CHURCH, light);
    expect(light.intensity).toBeGreaterThan(0);
    ambience.animate(0.5);
    expect(light.intensity).toBeGreaterThan(0);
    ambience.dispose();
    expect(light.intensity).toBe(0);
  });

  it("햇살 줄기는 동쪽 벽 신자석 쪽 창에서 시작", () => {
    const altar = WORLD.CHURCH.props.find((prop) => prop.kind === "ALTAR")!;
    const windows = shaftWindows(WORLD.CHURCH);
    expect(windows.length).toBeGreaterThan(2);
    for (const { center } of windows) {
      expect(center.x).toBeGreaterThan(WORLD.CHURCH.floor.maxX - 0.3);
      expect(center.z).toBeGreaterThan(altar.center.z + altar.size.z / 2);
    }
  });

  it("내 자리에서 앉거나 선 눈으로 제대·사제석·감실을 보는 시선이 줄기 판을 지나지 않음", () => {
    const ambience = createChurchAmbience(WORLD.CHURCH, new PointLight());
    const [shafts] = drawn(ambience.group);
    const solid = new Mesh(shafts.geometry, new MeshBasicMaterial({ side: DoubleSide }));
    const targets = WORLD.CHURCH.props
      .filter((prop) => ["ALTAR", "PRIEST_CHAIR", "TABERNACLE", "CROSS", "AMBO"].includes(prop.kind))
      .map((prop) => new Vector3(prop.center.x, Math.min(prop.height, 2), prop.center.z));
    const seats = WORLD.CHURCH.seats.filter((seat) => seat.occupant === "PLAYER");
    expect(seats.length).toBeGreaterThan(1);
    const ray = new Raycaster();
    for (const seat of seats) {
      for (const eye of [SEATED_EYE_HEIGHT, STANDING_EYE_HEIGHT]) {
        const spot = eye === STANDING_EYE_HEIGHT ? pewStandSpot(seat) : seat.position;
        const from = new Vector3(spot.x, eye, spot.z);
        for (const target of targets) {
          const toward = target.clone().sub(from);
          ray.set(from, toward.clone().normalize());
          ray.far = toward.length();
          // 바닥 웅덩이는 시선보다 아래라 맞지 않음
          expect(ray.intersectObject(solid).length, `${seat.id} ${eye.toFixed(2)} -> ${target.toArray()}`).toBe(0);
        }
      }
    }
    // 신자 머리 위를 지나도록 판은 선 눈보다 높은 곳에서 끝남
    const heights = shafts.geometry.getAttribute("position");
    const pools = shafts.geometry.getAttribute("pool");
    for (let i = 0; i < heights.count; i++) {
      if (pools.getX(i) < 0.5) expect(heights.getY(i)).toBeGreaterThan(STANDING_EYE_HEIGHT + 0.3);
    }
    ambience.dispose();
  });
});
