import { inject, Injectable } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { DUNGEON_GRID_SIZE, DungeonBuildService } from '@axe/application/tabletop/dungeon-build.service';
import { GameObject } from '@axe/core/sync/game-object';
import { delay } from '@axe/core/util/delay';
import type { UvttDoor, UvttLight, UvttLine, UvttMap } from '@axe/domain/map-import/uvtt';
import { joinedLines } from '@axe/domain/map-import/wall-lines';
import { DUNGEON_PROP_ASSET_URLS, WALL_TEXTURE_ASSET_URLS } from '@axe/domain/media/texture-catalog';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { LightSource } from '@axe/domain/tabletop/light-source';
import { encodeTerrainPassage } from '@axe/domain/tabletop/move/terrain-passage';
import { DoorStyle, Terrain, TerrainViewState } from '@axe/domain/tabletop/terrain';

const CELL = DUNGEON_GRID_SIZE;

/** How high the walls and the doors stand, in cells: over the eyes of whoever stands on the floor. */
const WALL_HEIGHT = 2;
/** How thick a wall is that only the picture shows, in cells: enough to be crossed, and next to nothing of a cell. */
const UNSEEN_THICKNESS = 0.05;
const STANDING_THICKNESS = 0.15;
const DOOR_THICKNESS = 0.2;
/** The picture of a wall that is not seen: one that is wholly clear, as a block with none is drawn as glass. */
const CLEAR_PICTURE = 'assets/images/clear.png';
/** How many things are put on the table before the thread is handed back. */
const CHUNK_SIZE = 32;

/** What of a map is put on the table made of it. */
export interface UvttBuildOptions {
  readonly name: string;
  /** The picture of the map as this room holds it. */
  readonly imageIdentifier: string;
  readonly walls: boolean;
  /** Whether the outlines of things that stand on the map are walls as well. */
  readonly things: boolean;
  readonly doors: boolean;
  readonly lights: boolean;
  /** Whether the walls stand as blocks to be seen, or are left to the picture. */
  readonly standing: boolean;
  /** Whether the table is dark but for its lights. */
  readonly dark: boolean;
}

/** How many blocks of wall a map comes to, its stretches along one line put together. */
export function uvttWallsOf(map: UvttMap, options: Pick<UvttBuildOptions, 'walls' | 'things'>): UvttLine[] {
  return joinedLines([...(options.walls ? map.walls : []), ...(options.things ? map.things : [])]);
}

/**
 * Makes a table of a map drawn for a virtual table: its picture on the floor, and its walls, doors and lights
 * as blocks and lights like any other. A wall lets nobody through and stops sight and light, whether it is seen
 * or left to the picture. The table is made but not turned to, and a map is taken away with its table rather
 * than as a hand's doing is taken back.
 */
@Injectable({ providedIn: 'root' })
export class UvttBuildService {
  private readonly dungeon = inject(DungeonBuildService);
  private readonly t = inject(TRANSLATE_FN);

  async build(
    map: UvttMap,
    options: UvttBuildOptions,
    onProgress?: (done: number, total: number) => void
  ): Promise<GameTable> {
    const table = GameObject.unwatched(() => this.makeTable(map, options));
    const walls = uvttWallsOf(map, options);
    const works = [
      ...walls.map((line) => () => this.wallOn(line, options.standing)),
      ...(options.doors ? map.doors : []).map((door) => () => this.doorOn(door)),
      ...(options.lights ? map.lights : []).map((light) => () => this.lightOn(light)),
    ];
    for (const [index, make] of works.entries()) {
      GameObject.unwatched(() => table.appendChild(make()));
      if ((index + 1) % CHUNK_SIZE === 0) {
        onProgress?.(index + 1, works.length);
        await delay();
      }
    }
    onProgress?.(works.length, works.length);
    return table;
  }

  private makeTable(map: UvttMap, options: UvttBuildOptions): GameTable {
    const table = new GameTable();
    table.name = options.name;
    table.width = map.cols;
    table.height = map.rows;
    table.gridSize = CELL;
    table.imageIdentifier = options.imageIdentifier;
    table.darknessEnabled = options.dark;
    table.initialize();
    return table;
  }

  private wallOn(line: UvttLine, standing: boolean): Terrain {
    const face = this.dungeon.registerAsset(standing ? WALL_TEXTURE_ASSET_URLS.wall_ashlar : CLEAR_PICTURE);
    const wall = this.slabOn(line, standing ? STANDING_THICKNESS : UNSEEN_THICKNESS, 'wall', face);
    wall.isTiledTexture = standing;
    wall.isDropShadow = standing;
    return wall;
  }

  private doorOn(door: UvttDoor): Terrain {
    const slab = this.slabOn(
      door,
      DOOR_THICKNESS,
      'door',
      this.dungeon.registerAsset(DUNGEON_PROP_ASSET_URLS.door_wood)
    );
    slab.doorStyle = DoorStyle.SWING;
    slab.isDoorOpen = door.isOpen;
    return slab;
  }

  /** A block standing along a line, turned with it about its middle. */
  private slabOn({ from, to }: UvttLine, thickness: number, name: 'wall' | 'door', face: string): Terrain {
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const slab = Terrain.create(this.t(`feature.mapImport.piece.${name}`), length, thickness, WALL_HEIGHT, face, face);
    slab.mode = TerrainViewState.ALL;
    slab.isLocked = true;
    slab.passage = encodeTerrainPassage('shut');
    slab.rotate = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
    slab.location = {
      name: 'table',
      x: ((from.x + to.x - length) / 2) * CELL,
      y: ((from.y + to.y - thickness) / 2) * CELL,
    };
    slab.posZ = 0;
    return slab;
  }

  /** A lamp shining as far as the map says, half of it bright, its picture's middle where the map has the light. */
  private lightOn({ at, range, color }: UvttLight): LightSource {
    const lamp = LightSource.create(this.t('feature.mapImport.piece.light'));
    lamp.lightEnabled = true;
    lamp.lightBrightRadius = Math.max(0.5, Math.round(range) / 2);
    lamp.lightDimRadius = Math.max(1, Math.round(range * 2) / 2);
    if (color) lamp.lightColor = color;
    lamp.isLock = true;
    lamp.location = { name: 'table', x: (at.x - 0.5) * CELL, y: (at.y - 0.5) * CELL };
    lamp.posZ = 0;
    return lamp;
  }
}
