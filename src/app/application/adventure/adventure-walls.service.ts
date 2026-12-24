import { inject, Injectable } from '@angular/core';
import type { AdventureBoard } from '@axe/application/adventure/adventure-board.service';
import { DungeonBuildService } from '@axe/application/tabletop/dungeon-build.service';
import { GameObject } from '@axe/core/sync/game-object';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { changeStanding, standingOf } from '@axe/domain/adventure/run-board';
import { blocksOfStone, stoneBlockAt } from '@axe/domain/adventure/stone-blocks';
import { TEXTURE_ASSET_URLS, WALL_TEXTURE_ASSET_URLS, WALL_TOP_TEXTURE } from '@axe/domain/media/texture-catalog';
import type { StandingSpell, StandingWall } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL } from '@axe/domain/rules5e/battle-ground';
import { lastingWalls } from '@axe/domain/rules5e/lasting-stone';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import type { MapRect } from '@axe/domain/tabletop/map-blocks';
import { blockOrigin } from '@axe/domain/tabletop/map-grid';
import { Terrain, TerrainViewState } from '@axe/domain/tabletop/terrain';

/** What a wall a spell left for good is faced with. */
const FACING = 'wall_ashlar';

/**
 * The walls spells leave for good, as blocks of the table like any other: they keep the eyes and the light of the table
 * out, stand on though the adventure is over, and whoever runs the room may take them away. For as long as it goes on
 * they are walls of stone as well, as high as they were raised, a section of which may be struck to pieces.
 *
 * Asked of the seat that runs the adventure alone.
 */
@Injectable({ providedIn: 'root' })
export class AdventureWallsService {
  private readonly builds = inject(DungeonBuildService);

  /**
   * Has the walls that stay for good, of those the spells of a board left, stand on its table as blocks, a section of
   * them not broken yet as its own, which the walls tell of from then on for what is written down of them after this.
   */
  settle(board: AdventureBoard): void {
    for (const { spell, wall } of lastingWalls(board.battle.standing)) {
      if (wall.built) continue;
      const whole = (wall.sections ?? []).flatMap(({ hp }, at) => (hp > 0 ? [at] : []));
      for (const { section, rect } of blocksOfStone(board.grid, wall))
        if (whole.includes(section)) this.raise(board, spell, wall, rect);
      wall.built = whole;
    }
  }

  /**
   * Takes the blocks off the table that sections of such walls stood as which are broken by now, and what is told of a
   * wall with none of it left.
   */
  fell(run: DungeonRun): void {
    const { table } = run;
    const standing = standingOf(run);
    const isBroken = ({ sections = [] }: StandingWall, at: number): boolean => (sections[at]?.hp ?? 0) <= 0;
    const worn = lastingWalls(standing).filter(({ wall }) => wall.built?.some((at) => isBroken(wall, at)));
    if (!table || worn.length < 1) return;
    const grid = cellGridOf(table.width, table.height, table.gridSize, table.gridType);
    const terrains = table.children.filter((child): child is Terrain => child instanceof Terrain);
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        for (const { wall } of worn) {
          const { built = [] } = wall;
          const broken = built.filter((at) => isBroken(wall, at));
          for (const one of blocksOfStone(grid, wall))
            if (broken.includes(one.section)) stoneBlockAt(grid, terrains, one)?.destroy();
          wall.built = built.filter((at) => !broken.includes(at));
        }
        const isLeft = ({ wall }: StandingSpell): boolean =>
          !worn.some((one) => one.wall === wall && !wall.built?.length);
        changeStanding(run, standing.filter(isLeft));
      })
    );
  }

  private raise({ table, grid, words }: AdventureBoard, spell: string, { high }: StandingWall, rect: MapRect): void {
    const side = this.builds.registerAsset(WALL_TEXTURE_ASSET_URLS[FACING]);
    const top = this.builds.registerAsset(TEXTURE_ASSET_URLS[WALL_TOP_TEXTURE[FACING]]);
    const block = Terrain.create(words.spell(spell), rect.w, rect.h, high / FEET_A_CELL, side, top);
    block.mode = TerrainViewState.ALL;
    block.isTiledTexture = true;
    block.isLocked = true;
    block.blocksSight = true;
    block.blocksLight = true;
    block.location = { name: 'table', ...blockOrigin(rect, grid) };
    block.posZ = 0;
    table.appendChild(block);
  }
}
