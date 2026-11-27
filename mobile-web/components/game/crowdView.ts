import { Group } from "three";
import { lookOf } from "@/game/art/looks";
import type { ActorPose, GestureMotion } from "@/game/massStaging";
import { createCharacterView, type CharacterView } from "./characterView";
import type { ModelLibrary } from "./modelLibrary";

export type HandReach = NonNullable<ReturnType<CharacterView["handReach"]>> & { id: string };

export type CrowdView = {
  group: Group;
  setPoses: (poses: ActorPose[], gesture: GestureMotion | null) => void;
  animate: (deltaSeconds: number) => void;
  handReaches: () => HandReach[];
  dispose: () => void;
};

export function createCrowdView(library: ModelLibrary): CrowdView {
  const group = new Group();
  const people = new Map<string, CharacterView>();

  return {
    group,
    setPoses: (poses, gesture) => {
      const present = new Set<string>();
      for (const pose of poses) {
        present.add(pose.id);
        let person = people.get(pose.id);
        if (!person) {
          person = createCharacterView(library, lookOf(pose.role, pose.id));
          person.snapPose(pose.position, pose.facing);
          group.add(person.group);
          people.set(pose.id, person);
        }
        person.setPose(
          pose.position,
          pose.facing,
          pose.walking ? "WALK" : "IDLE",
          pose.sit,
          pose.walking ? null : gesture,
        );
      }
      for (const [id, person] of people) {
        if (present.has(id)) continue;
        person.dispose();
        people.delete(id);
      }
    },
    animate: (deltaSeconds) => {
      for (const person of people.values()) person.animate(deltaSeconds);
    },
    handReaches: () =>
      [...people].flatMap(([id, person]) => {
        const reach = person.handReach();
        return reach ? [{ id, ...reach }] : [];
      }),
    dispose: () => {
      for (const person of people.values()) person.dispose();
      people.clear();
      group.removeFromParent();
    },
  };
}
