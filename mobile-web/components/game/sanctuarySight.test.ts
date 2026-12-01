import { Raycaster, Vector3 } from "three";
import { afterAll, describe, expect, it } from "vitest";
import { lookOf } from "@/game/art/looks";
import { SANCTUARY_LAMP, TABERNACLE } from "@/game/art/liturgyKit";
import { SEATED_EYE_HEIGHT, STANDING_EYE_HEIGHT } from "@/game/bodyScale";
import { pewStandSpot } from "@/game/massStaging";
import { WORLD } from "@/game/worldMap";
import { createCharacterView } from "./characterView";
import { createPlaceView } from "./placeView";

// 1인칭 눈에서 감실등 유리와 감실 받침대가 보이는지. 신자석에 다른 신자를 앉혀 두고 그린 장소에 광선을 쏨
const church = WORLD.CHURCH;
const tabernacle = church.props.find((prop) => prop.kind === "TABERNACLE")!;
const playerSeats = church.seats.filter((seat) => seat.occupant === "PLAYER");
const glassBottom = SANCTUARY_LAMP.pole + 0.03;
const lampGlass = new Vector3(tabernacle.center.x + SANCTUARY_LAMP.x, glassBottom + SANCTUARY_LAMP.glass / 2, tabernacle.center.z);
// 받침대 앞면. 받침대 깊이는 감실 함보다 0.14 넓음
const STAND_FRONT = (TABERNACLE.depth + 0.14) / 2;
// 받침대가 제대 너머로 감실 함 높이의 절반 넘게 드러나야 함이 제대 위가 아니라 뒤에 선 받침대 위로 보임
const STAND_BAND = TABERNACLE.height * 0.55;

describe("1인칭에서 감실이 보임", () => {
  const place = createPlaceView(church);
  const crowd = church.seats
    .filter((seat) => seat.occupant === "NPC")
    .map((seat) => {
      const view = createCharacterView(lookOf("CONGREGATION", seat.id));
      view.snapPose(seat.position, seat.facing);
      view.setPose(seat.position, seat.facing, "IDLE", 1, null);
      view.animate(1 / 60);
      return view;
    });
  const targets = [place.group, ...crowd.map((view) => view.group)];
  for (const group of targets) group.updateMatrixWorld(true);
  const ray = new Raycaster();
  const firstHit = (eye: Vector3, target: Vector3) => {
    ray.set(eye, target.clone().sub(eye).normalize());
    ray.far = eye.distanceTo(target) + 0.5;
    return ray.intersectObjects(targets, true)[0];
  };
  const eyes = playerSeats.flatMap((seat) => {
    const stand = pewStandSpot(seat);
    return [
      [`${seat.id} 앉음`, new Vector3(seat.position.x, SEATED_EYE_HEIGHT, seat.position.z)],
      [`${seat.id} 섬`, new Vector3(stand.x, STANDING_EYE_HEIGHT, stand.z)],
    ] as Array<[string, Vector3]>;
  });

  it("모든 사용자 자리의 앉은·선 눈에서 감실등 빨간 유리가 촛대·제대·다른 신자에 가리지 않음", () => {
    const hidden = eyes.filter(([, eye]) => {
      const hit = firstHit(eye, lampGlass);
      return !hit || hit.point.distanceTo(lampGlass) > SANCTUARY_LAMP.cup + 0.02;
    });
    expect(hidden.map(([label]) => label)).toEqual([]);
  });

  it("모든 사용자 자리의 앉은 눈에서 감실 받침대가 제대 너머로 띠처럼 드러남", () => {
    const front = tabernacle.center.z + STAND_FRONT;
    const seen = (eye: Vector3, y: number) => {
      const target = new Vector3(tabernacle.center.x, y, front);
      const hit = firstHit(eye, target);
      return !!hit && hit.point.distanceTo(target) < 0.03;
    };
    const bands = eyes
      .filter(([label]) => label.endsWith("앉음"))
      .map(([label, eye]): [string, number] => {
        // 받침대 앞면에서 보이는 가장 낮은 높이
        let [low, high] = [0, TABERNACLE.stand - 0.01];
        if (!seen(eye, high)) return [label, 0];
        for (let i = 0; i < 20; i++) {
          const middle = (low + high) / 2;
          if (seen(eye, middle)) high = middle;
          else low = middle;
        }
        return [label, TABERNACLE.stand - high];
      });
    if (process.env.SIGHT_REPORT) console.log("BANDS", JSON.stringify(bands));
    expect(bands.filter(([, band]) => band < STAND_BAND)).toEqual([]);
  });

  afterAll(() => {
    place.dispose();
    for (const view of crowd) view.dispose();
  });
});
