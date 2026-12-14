import type { MinigameLook } from '@axe/domain/minigame/minigame-look';
import { lampOf } from '@axe/infrastructure/minigame-3d/minigame-scene-kit';
import { disposeObject } from '@axe/infrastructure/three-kit/dispose';
import { Group, type Material, type Mesh, type Object3D } from 'three/webgpu';

/** Where each look's chō-han model is served from, alongside the app: its room, table and props, and the die and chip. */
export function tableUrlOf(look: MinigameLook): string {
  return `assets/models/chohan/${look}.glb`;
}

/** Where each look's own sic bo parts are served from, alongside the app: the dish, the cover and the layout's rim. */
export function partsUrlOf(look: MinigameLook): string {
  return `assets/models/sicbo/${look}.glb`;
}

/** The parts of a look's models: what stands still about the cloth, and what moves on it. */
export interface Kit {
  readonly look: MinigameLook;
  /** The room, the table, the rim of the layout and what stands on and by the table, with the look's lamps. */
  readonly set: Group;
  /** The room alone, left out where the table floats over the play table. */
  readonly room: Object3D | null;
  readonly dish: Object3D;
  readonly cover: Object3D;
  readonly die: Object3D;
  readonly chip: Object3D;
  readonly chipHeight: number;
  /** The height the dice lie at in the dish. */
  readonly floor: number;
  /**
   * What is see-through in the models, as they were made, for the lighter way to change and change back,
   * and whether it is the cover's, which the lighter way draws solid rather than leaving out.
   */
  readonly seeThrough: readonly { readonly mesh: Mesh; readonly opacity: number; readonly kept: boolean }[];
}

/**
 * Takes a look's models apart into the parts the scene moves and what stands still, its lamps lit: the
 * chō-han table's room, table, props, die and chip, and sic bo's dish, cover and the layout's rim.
 */
export function kitOf(look: MinigameLook, table: Object3D, parts: Object3D): Kit {
  const set = new Group();
  let room: Object3D | null = null;
  let dish: Object3D | null = null;
  let cover: Object3D | null = null;
  let die: Object3D | null = null;
  let chip: Object3D | null = null;
  let chipHeight = 0.02;
  let floor = 0.05;
  const unused: Object3D[] = [];
  for (const child of [...table.children, ...parts.children]) {
    const lamp = lampOf(child);
    if (lamp) {
      set.add(lamp);
      continue;
    }
    child.removeFromParent();
    const part = child.userData['part'];
    if (part === 'dish' || part === 'cover' || part === 'die' || part === 'chip') {
      child.position.set(0, 0, 0);
      child.rotation.set(0, 0, 0);
    }
    if (part === 'dish') {
      dish = child;
      floor = Number(child.userData['floor']) || floor;
    } else if (part === 'cover') cover = child;
    else if (part === 'die') die = child;
    else if (part === 'chip') {
      chip = child;
      chipHeight = Number(child.userData['height']) || chipHeight;
    } else if (part === 'cup') unused.push(child);
    else {
      if (part === 'room') room = child;
      set.add(child);
    }
  }
  for (const thing of unused) disposeObject(thing);
  if (!dish || !cover || !die || !chip) throw new Error(`the ${look} models lack a part`);
  const seeThrough: { mesh: Mesh; opacity: number; kept: boolean }[] = [];
  for (const part of [set, dish, cover, die, chip]) {
    part.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = object.parent !== room;
      mesh.receiveShadow = true;
      const material = mesh.material as Material;
      if (material.transparent) seeThrough.push({ mesh, opacity: material.opacity, kept: part === cover });
    });
  }
  if (room) room.traverse((object) => ((object as Mesh).castShadow = false));
  return { look, set, room, dish, cover, die, chip, chipHeight, floor, seeThrough };
}
