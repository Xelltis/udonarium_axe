import { inject, Injectable } from '@angular/core';
import { type CastTools, makeFoes } from '@axe/application/adventure/adventure-cast';
import { RulesLibraryService } from '@axe/application/adventure/rules-library.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { DUNGEON_GRID_SIZE } from '@axe/application/tabletop/dungeon-build.service';
import {
  type GeneratedMap,
  MapGenerationService,
} from '@axe/application/tabletop/map-generation/map-generation.service';
import {
  DEFAULT_MAP_SETTINGS,
  type DungeonPlan,
  mapPlanOf,
  type MapSettings,
} from '@axe/application/tabletop/map-generation/map-settings';
import { emitSelectGameTable } from '@axe/core/event/domain-events';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { seededRandom, seedOf } from '@axe/core/util/seeded-random';
import { planBands } from '@axe/domain/adventure/adventure-bands';
import { type AdventureZoneId, adventureZoneOf, LAST_FLOOR } from '@axe/domain/adventure/adventure-zone';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { musterParty } from '@axe/domain/adventure/muster';
import { ailingOf, isFoulZone } from '@axe/domain/adventure/run-ailments';
import {
  creatureOfPiece,
  keepAiling,
  keepLairs,
  keepResting,
  keepSnares,
  keepWorn,
} from '@axe/domain/adventure/run-board';
import { readRunGrade, readRunOptions, type RunBand, type RunOptions } from '@axe/domain/adventure/run-records';
import { comesRiding, seatAnew } from '@axe/domain/adventure/run-riding';
import { foesOf } from '@axe/domain/adventure/run-sides';
import { kegsOfLayout, levelOf, placeFilth, placeSnares } from '@axe/domain/adventure/run-snares';
import { blockOf, type RunThing, thingsOfLayout } from '@axe/domain/adventure/run-things';
import { groundOfTable } from '@axe/domain/adventure/table-ground';
import { GameCharacter } from '@axe/domain/character/game-character';
import { footprintOf } from '@axe/domain/rules5e/battle-ground';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { markForScenes } from '@axe/domain/scene/scene-cast';
import type { DungeonLayout } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { roomCells } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { cellColRow, cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import type { GameTable } from '@axe/domain/tabletop/game-table';
import { TableMoveCost } from '@axe/domain/tabletop/table-move-cost';
import { triggersOn } from '@axe/domain/tabletop/table-trigger';
import { Terrain } from '@axe/domain/tabletop/terrain';

/** Which floor is to be built. */
export interface FloorWish {
  readonly zone: AdventureZoneId;
  readonly floor: number;
  readonly seed: number;
  readonly options: RunOptions;
}

/** A floor that has been built, with nobody on it yet. */
export interface BuiltFloor {
  readonly map: GeneratedMap;
  readonly layout: DungeonLayout;
}

/** How a build is getting on, from nought to one. */
export type FloorProgress = (done: number) => void;

/**
 * The floors of an adventure: building one, and having the party come to it. The first one and every one
 * below it come about here alike.
 */
@Injectable({ providedIn: 'root' })
export class AdventureFloorService {
  private readonly library = inject(RulesLibraryService);
  private readonly maps = inject(MapGenerationService);
  private readonly chat = inject(ChatMessageService);
  private readonly images = inject(ImageStorage);
  private readonly store = inject(ObjectStore);
  private readonly t = inject(TRANSLATE_FN);

  /** The name the table of a floor goes by. */
  nameOf(zone: AdventureZoneId, floor: number): string {
    return this.t('feature.dungeonRun.floorName', { zone: this.t(`feature.dungeonRun.zone.${zone}`), floor });
  }

  /** What the pieces of an adventure are made with. Rejects where the rules cannot be read. */
  async toolsOf(edition: RulesEdition): Promise<CastTools> {
    const [shelf, words] = await Promise.all([this.library.shelf(edition), this.library.words(edition)]);
    return { shelf, words, t: this.t, images: this.images };
  }

  /** Builds a floor as a table of its own, which nobody is shown yet. Rejects where it cannot be. */
  async build(wish: FloorWish, onProgress?: FloorProgress): Promise<BuiltFloor> {
    const settings = settingsOf(wish);
    const map = await this.maps.build(
      settings,
      { name: this.nameOf(wish.zone, wish.floor), fogEnabled: true, musterParty: '', lightMotion: '' },
      (done, total) => onProgress?.(done / Math.max(1, total))
    );
    if (!map) throw new Error('the floor has more to it than a table may hold');
    return { map, layout: (mapPlanOf(settings) as DungeonPlan).layout };
  }

  /** Takes a floor nobody has come to away again. */
  discard({ map }: BuiltFloor): void {
    this.maps.discard(map);
  }

  /** Takes a floor the party has left away, its painted ground with it. */
  remove(table: GameTable): void {
    this.maps.discard({ table, floorImage: table.imageIdentifier, summary: '' });
  }

  /** Shows everybody the floor the party has come to, and tells the room of it. */
  enter(run: DungeonRun): void {
    emitSelectGameTable({ identifier: run.tableIdentifier });
    this.chat.sendSystemNotice(
      'adventure',
      encodeI18nMessage('feature.dungeonRun.said.entered', {
        zone: encodeI18nMessage(`feature.dungeonRun.zone.${adventureZoneOf(run.zone).id}`),
        floor: run.floor,
      })
    );
  }

  /**
   * Has the party come to a floor, the one the adventure says it is on: each stood at the way in, its foes set
   * out, as strong as those who come can be a match for, and all the adventure has to say of it written down.
   */
  settle(
    run: DungeonRun,
    { map: { table }, layout }: BuiltFloor,
    heroes: readonly GameCharacter[],
    tools: CastTools,
    allies: readonly GameCharacter[] = []
  ): void {
    const zone = adventureZoneOf(run.zone);
    table.fogColor = zone.fog;
    run.tableIdentifier = table.identifier;

    const terrains = table.children.filter((child): child is Terrain => child instanceof Terrain);
    const slow = table.children.filter((child): child is TableMoveCost => child instanceof TableMoveCost);
    const grid = cellGridOf(table.width, table.height, DUNGEON_GRID_SIZE, table.gridType);
    const ground = groundOfTable(grid, terrains, slow, triggersOn(table));
    const all = [...heroes, ...allies];
    const coming = all.filter((one) => !comesRiding(one, all));
    const spans = coming.map(({ size }) => Math.max(1, Math.round(size) || 1));
    const stands = musterParty(layout, ground, layout.mouth ?? layout.entrance, spans);
    coming.forEach((hero, index) => {
      const { col, row } = cellColRow(grid, stands[index]);
      hero.location = { name: 'table', x: col * DUNGEON_GRID_SIZE, y: row * DUNGEON_GRID_SIZE };
      hero.posZ = 0;
    });
    seatAnew(all, DUNGEON_GRID_SIZE);

    const start = stands.flatMap((at, index) => footprintOf(grid, { at, span: spans[index] }));
    const levels = heroes.map((hero) => creatureOfPiece(hero, tools.shelf)?.cr ?? 1);
    const planned = planBands({
      layout,
      ground,
      zone,
      monsters: tools.shelf.monsters,
      levels,
      grade: readRunGrade(run.grade),
      start,
      draw: seededRandom(run.seed + run.floor),
    });
    const { foeLook } = readRunOptions(run.options);
    const foes = makeFoes(planned, grid.cols, DUNGEON_GRID_SIZE, foesOf(run), { ...tools, foeLook });
    const everybody = this.store.getObjects<GameCharacter>(GameCharacter);
    run.bands = JSON.stringify(
      planned.map(({ room, mood, boss }, index): RunBand => ({
        id: `${index}`,
        room,
        mood,
        boss,
        pieces: markForScenes(foes[index], everybody),
        roused: false,
      }))
    );
    keepResting(
      run,
      planned.flatMap((band, index) => band.foes.map((foe, nth) => ({ ...foe, mark: foes[index][nth].sceneKey })))
    );

    keepLairs(
      run,
      planned.flatMap(({ room, boss, foes: set }, index) => {
        const cells = boss ? roomCells(layout, layout.rooms[room]) : [];
        return set.map(({ creature }, nth) => ({ creature, mark: foes[index][nth].sceneKey, cells }));
      })
    );

    const level = levelOf(levels);
    const { traps: count, dreads } = readRunOptions(run.options);
    const snares = placeSnares({
      layout,
      ground,
      count,
      dreads,
      level,
      grade: readRunGrade(run.grade),
      edition: tools.shelf.edition,
      start,
      draw: seededRandom(seedOf(`${run.seed}/${run.floor}/snares`)),
    });
    const { ailments } = readRunOptions(run.options);
    const drawAiling = seededRandom(seedOf(`${run.seed}/${run.floor}/ailments`));
    const isFoul = ailments && isFoulZone(zone.id);
    const filth = isFoul ? placeFilth({ layout, ground, start, draw: drawAiling }, snares) : [];
    keepSnares(run, [...snares, ...kegsOfLayout(layout, level), ...filth]);
    keepWorn(run);

    const laid = thingsOfLayout(layout);
    const bands = planned.map(({ foes: set }, index) =>
      set.map(({ creature }, nth) => ({ creature, mark: foes[index][nth].sceneKey }))
    );
    const { edition } = tools.shelf;
    const ailing = ailments
      ? ailingOf({ zone: zone.id, edition, bands, things: laid, draw: drawAiling })
      : { carriers: [], foul: [] };
    keepAiling(run, ailing);
    const things = laid.map((thing) => (ailing.foul.includes(thing.id) ? { ...thing, foul: true as const } : thing));
    const isLeftOut = ({ kind }: RunThing): boolean => kind === 'stairs' && run.floor >= LAST_FLOOR;
    for (const thing of things.filter(isLeftOut)) blockOf(terrains, thing, DUNGEON_GRID_SIZE)?.destroy();
    run.things = JSON.stringify(things.filter((thing) => !isLeftOut(thing)));
  }
}

/** What the map of a floor is built by. */
export function settingsOf({ zone, floor, seed, options }: FloorWish): MapSettings {
  return {
    ...DEFAULT_MAP_SETTINGS,
    atmosphere: adventureZoneOf(zone).atmosphere,
    roomCount: options.rooms,
    trapCount: 0,
    lever: true,
    seed: seed + floor * 7919,
  };
}
