import { type BattleGround, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import type { DungeonAtmosphereId } from '@axe/domain/tabletop/dungeon/dungeon-atmosphere';
import { planDungeon } from '@axe/domain/tabletop/dungeon/dungeon-generator';
import type { DungeonLayout } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { musterCells } from '@axe/domain/tabletop/dungeon/entrance-muster';

/** A floor laid out as an adventure lays one out, and the ground of it read off its blocks. */
export interface AdventureFloor {
  layout: DungeonLayout;
  ground: BattleGround;
  /** The cells a party of four comes in on. */
  start: number[];
}

/** Lays a floor out from a seed, with nothing put on a table. */
export function adventureFloor(seed: number, atmosphere: DungeonAtmosphereId = 'cathedral', rooms = 8): AdventureFloor {
  const { layout, blocks } = planDungeon({ atmosphere, roomCount: rooms, seed, lever: true });
  const ground = openGround(layout.width, layout.height);
  for (const block of blocks.blocks) {
    if (block.floorOnly || (block.kind !== 'wall' && block.kind !== 'prop' && block.kind !== 'door')) continue;
    const opaque = block.blocksSight ? GROUND.opaque : 0;
    const kind = block.kind === 'door' && !block.locked ? GROUND.door | opaque : GROUND.solid | opaque;
    for (let row = block.rect.y; row < block.rect.y + block.rect.h; row++) {
      for (let col = block.rect.x; col < block.rect.x + block.rect.w; col++) {
        ground.cells[row * layout.width + col] |= kind;
      }
    }
  }
  const start = musterCells(layout, layout.mouth ?? layout.entrance, 4).map(({ x, y }) => y * layout.width + x);
  return { layout, ground, start };
}
