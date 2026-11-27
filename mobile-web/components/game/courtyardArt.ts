import { Group } from "three";
import type { ArtPiece } from "@/game/art/courtyardLayout";
import { castShadows } from "./lighting";
import type { ModelLibrary } from "./modelLibrary";
import { PALETTE } from "./palette";
import type { ShapeKit } from "./shapeKit";

// 조각을 group 값마다 하나의 그룹으로 묶음. 그룹의 userData.propId가 탭·비치기에서 소품을 가리킴
export function buildArt(pieces: ArtPiece[], library: ModelLibrary, kit: ShapeKit): Map<string, Group> {
  const groups = new Map<string, Group>();
  for (const piece of pieces) {
    let group = groups.get(piece.group);
    if (!group) {
      group = new Group();
      group.userData.propId = piece.group;
      groups.set(piece.group, group);
    }
    if (piece.kind === "MODEL") {
      const { model, position, scale, turn } = piece.placement;
      const object = library.clone(model);
      object.position.set(...position);
      object.scale.set(...scale);
      object.rotation.y = (turn * Math.PI) / 2;
      if (piece.shadow) castShadows(object);
      group.add(object);
      continue;
    }
    const { min, max } = piece.box;
    group.add(
      kit.box(
        PALETTE[piece.color],
        [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
        [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
      ),
    );
  }
  return groups;
}
