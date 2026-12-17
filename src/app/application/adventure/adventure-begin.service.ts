import { inject, Injectable } from '@angular/core';
import {
  bringHero,
  type CastTools,
  lightTheWay,
  makeFoes,
  makeHeroes,
  type ReadyHero,
} from '@axe/application/adventure/adventure-cast';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureSeatService } from '@axe/application/adventure/adventure-seat.service';
import { takeOrderItemAway } from '@axe/application/adventure/adventure-sheet';
import { undressFighter } from '@axe/application/adventure/battle-dress';
import { RulesLibraryService } from '@axe/application/adventure/rules-library.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { DUNGEON_GRID_SIZE } from '@axe/application/tabletop/dungeon-build.service';
import { GameTableService } from '@axe/application/tabletop/game-table.service';
import { MapGenerationService } from '@axe/application/tabletop/map-generation/map-generation.service';
import {
  DEFAULT_MAP_SETTINGS,
  type DungeonPlan,
  mapPlanOf,
  type MapSettings,
} from '@axe/application/tabletop/map-generation/map-settings';
import { emitSelectGameTable } from '@axe/core/event/domain-events';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { seededRandom } from '@axe/core/util/seeded-random';
import { planBands } from '@axe/domain/adventure/adventure-bands';
import { type AdventureZoneId, adventureZoneOf } from '@axe/domain/adventure/adventure-zone';
import { bringThingsBack, putThingsAway } from '@axe/domain/adventure/away-things';
import { type BroughtPiece, giveBackPiece, readBrought, takeDownPiece } from '@axe/domain/adventure/brought';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { musterParty } from '@axe/domain/adventure/muster';
import { readOwnSheet } from '@axe/domain/adventure/own-hero';
import {
  readMarks,
  readRoomBefore,
  readRunBands,
  readRunOptions,
  type RoomBefore,
  type RunBand,
  type RunOptions,
} from '@axe/domain/adventure/run-records';
import { groundOfTable } from '@axe/domain/adventure/table-ground';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataSummarySetting, type SortOrder } from '@axe/domain/data/data-summary-setting';
import { Party, PARTY_COLORS } from '@axe/domain/party/party';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { xpAtLevel } from '@axe/domain/rules5e/adventurers';
import { footprintOf } from '@axe/domain/rules5e/battle-ground';
import type { EncounterGrade } from '@axe/domain/rules5e/encounter';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { markForScenes, piecesByKey } from '@axe/domain/scene/scene-cast';
import { cellColRow, cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableMoveCost } from '@axe/domain/tabletop/table-move-cost';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { Terrain } from '@axe/domain/tabletop/terrain';

/** What an adventure is begun with. */
export interface RunWish {
  readonly zone: AdventureZoneId;
  readonly floor: number;
  readonly seed: number;
  readonly edition: RulesEdition;
  readonly grade: EncounterGrade;
  readonly options: RunOptions;
  readonly heroes: readonly ReadyHero[];
  /** The characters of somebody's own that go down with them, by their identifiers. */
  readonly own: readonly string[];
}

/** How a build is getting on, from nought to one. */
export type RunProgress = (done: number) => void;

/**
 * Begins an adventure and ends it: the floor built and peopled, the party stood at its way in, what
 * stood about the room's tables put away, and everybody shown the new table; and at the end all of it
 * taken back, and the room where it was.
 *
 * Nothing here is taken back by undo: an adventure is ended, not undone.
 */
@Injectable({ providedIn: 'root' })
export class AdventureBeginService {
  private readonly library = inject(RulesLibraryService);
  private readonly maps = inject(MapGenerationService);
  private readonly tables = inject(GameTableService);
  private readonly fights = inject(AdventureFightService);
  private readonly chat = inject(ChatMessageService);
  private readonly seat = inject(AdventureSeatService);
  private readonly images = inject(ImageStorage);
  private readonly store = inject(ObjectStore);
  private readonly t = inject(TRANSLATE_FN);

  /** The name the table of a floor goes by. */
  floorName(zone: AdventureZoneId, floor: number): string {
    return this.t('feature.dungeonRun.floorName', { zone: this.t(`feature.dungeonRun.zone.${zone}`), floor });
  }

  /**
   * Begins the adventure asked for, ending the one the room is on, and answers it. Where another seat
   * begins one while this one is still at building the floor, it is theirs the room goes on, and this
   * seat answers that. Rejects where the rules or the pictures could not be read, with the room as it was.
   */
  async begin(wish: RunWish, onProgress?: RunProgress): Promise<DungeonRun> {
    const before = DungeonRun.current();
    const [shelf, words] = await Promise.all([this.library.shelf(wish.edition), this.library.words(wish.edition)]);
    const tools: CastTools = { shelf, words, t: this.t, images: this.images };
    const settings = settingsOf(wish);
    const map = await this.maps.build(
      settings,
      { name: this.floorName(wish.zone, wish.floor), fogEnabled: true, musterParty: '', lightMotion: '' },
      (done, total) => onProgress?.(done / Math.max(1, total))
    );
    if (!map) throw new Error('the floor has more to it than a table may hold');
    if (wish.heroes.length < 1 && this.ownOf(wish).length < 1) {
      this.maps.discard(map);
      throw new Error('there is nobody left to go down');
    }

    const going = DungeonRun.current();
    if (going && going !== before) {
      this.maps.discard(map);
      return going;
    }
    const home = going?.home ?? TableSelecter.instance.viewTable;
    if (going) this.end(going);
    const run = GameObject.unwatched(() =>
      GameObject.batch(() => this.people(wish, map.table, mapPlanOf(settings) as DungeonPlan, home, tools))
    );
    emitSelectGameTable({ identifier: map.table.identifier });
    this.chat.sendSystemNotice(
      'adventure',
      encodeI18nMessage('feature.dungeonRun.said.entered', {
        zone: encodeI18nMessage(`feature.dungeonRun.zone.${wish.zone}`),
        floor: wish.floor,
      })
    );
    return run;
  }

  /**
   * Ends an adventure: its foes, its ready heroes and its floor go, and the room is as it was before. Those
   * somebody brought of their own go back where they stood, with the hit points they came out with.
   */
  end(run: DungeonRun): void {
    GameObject.unwatched(() => {
      const floor = run.table;
      const home = run.home ?? this.store.getObjects(GameTable).find((table) => table !== floor) ?? null;
      GameObject.batch(() => {
        const named = piecesByKey(this.store.getObjects<GameCharacter>(GameCharacter));
        const brought = new Map(readBrought(run.brought).map((one) => [one.mark, one]));
        for (const mark of [...readMarks(run.heroes), ...readRunBands(run.bands).flatMap(({ pieces }) => pieces)]) {
          const piece = named.get(mark);
          const before = brought.get(mark);
          if (piece && before) this.sendBack(piece, before);
          else piece?.destroy();
        }
        for (const side of [heroesOf(run), foesOf(run)]) this.store.get(side)?.destroy();
        giveRoomBack(readRoomBefore(run.before));
        bringThingsBack();
      });
      this.fights.stopRounds();
      if (home) emitSelectGameTable({ identifier: home.identifier });
      if (floor && home && !readRunOptions(run.options).keepsFloors) {
        this.maps.discard({ table: floor, floorImage: floor.imageIdentifier, summary: '' });
      }
      run.destroy();
    });
  }

  private sendBack(piece: GameCharacter, before: BroughtPiece): void {
    undressFighter(piece);
    takeOrderItemAway(piece);
    giveBackPiece(piece, before);
  }

  private ownOf({ own }: RunWish): GameCharacter[] {
    return own.flatMap((identifier) => {
      const piece = this.store.get(identifier);
      return piece instanceof GameCharacter ? [piece] : [];
    });
  }

  private people(
    wish: RunWish,
    table: GameTable,
    { layout }: DungeonPlan,
    home: GameTable | null,
    tools: CastTools
  ): DungeonRun {
    table.fogColor = adventureZoneOf(wish.zone).fog;

    const run = new DungeonRun();
    run.tableIdentifier = table.identifier;
    run.homeIdentifier = home?.identifier ?? '';
    run.zone = wish.zone;
    run.floor = wish.floor;
    run.seed = wish.seed;
    run.edition = wish.edition;
    run.grade = wish.grade;
    run.options = JSON.stringify(wish.options);
    run.startedBy = PeerCursor.myCursor?.userId ?? '';
    run.startedAt = Date.now();
    this.seat.claim(run);

    this.gather(heroesOf(run), 'heroes', PARTY_COLORS[0]).players = this.playersHere().join(' ');
    this.gather(foesOf(run), 'foes', PARTY_COLORS[1]);

    const terrains = table.children.filter((child): child is Terrain => child instanceof Terrain);
    for (const terrain of terrains) if (terrain.isDoorLocked) terrain.isDoorLocked = false;

    const own = this.ownOf(wish);
    const marks = markForScenes(own, this.store.getObjects<GameCharacter>(GameCharacter));
    run.brought = JSON.stringify(own.map((piece, index) => takeDownPiece(piece, marks[index])));
    for (const piece of own) bringHero(piece, heroesOf(run), tools);
    const heroes = [...own, ...makeHeroes(wish.heroes, heroesOf(run), tools)];
    lightTheWay(heroes);

    const slow = table.children.filter((child): child is TableMoveCost => child instanceof TableMoveCost);
    const grid = cellGridOf(table.width, table.height, DUNGEON_GRID_SIZE, table.gridType);
    const ground = groundOfTable(grid, terrains, slow);
    const spans = heroes.map(({ size }) => Math.max(1, Math.round(size) || 1));
    const stands = musterParty(layout, ground, layout.mouth ?? layout.entrance, spans);
    heroes.forEach((hero, index) => {
      const { col, row } = cellColRow(grid, stands[index]);
      hero.location = { name: 'table', x: col * DUNGEON_GRID_SIZE, y: row * DUNGEON_GRID_SIZE };
      hero.posZ = 0;
    });
    putThingsAway(heroes);

    const readyLevels = wish.heroes.map(({ level }) => level);
    const planned = planBands({
      layout,
      ground,
      zone: adventureZoneOf(wish.zone),
      monsters: tools.shelf.monsters,
      levels: [...own.map((piece) => readOwnSheet(piece).numbers.level), ...readyLevels],
      grade: wish.grade,
      start: stands.flatMap((at, index) => footprintOf(grid, { at, span: spans[index] })),
      draw: seededRandom(wish.seed + wish.floor),
    });
    const foes = makeFoes(planned, grid.cols, DUNGEON_GRID_SIZE, foesOf(run), tools);

    const everybody = this.store.getObjects<GameCharacter>(GameCharacter);
    run.heroes = JSON.stringify(markForScenes(heroes, everybody));
    run.xp = readyLevels.length > 0 ? xpAtLevel(Math.min(...readyLevels)) : 0;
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
    run.before = JSON.stringify(takeRoomOver(this.t('feature.dungeonRun.sheet.order')));
    run.initialize();
    this.fights.stopRounds();
    return run;
  }

  private playersHere(): string[] {
    return this.store
      .getObjects<PeerCursor>(PeerCursor)
      .filter((cursor) => cursor.role === PeerRole.Player && cursor.userId !== '')
      .map((cursor) => cursor.userId);
  }

  private gather(identifier: string, side: 'heroes' | 'foes', color: string): Party {
    const party = new Party(identifier);
    party.name = this.t(`feature.dungeonRun.side.${side}`);
    party.color = color;
    party.initialize();
    return party;
  }
}

/** The party the heroes of an adventure are in, by its identifier. */
export function heroesOf(run: DungeonRun): string {
  return `${run.identifier}_heroes`;
}

/** The party the foes of an adventure are in, by its identifier. */
export function foesOf(run: DungeonRun): string {
  return `${run.identifier}_foes`;
}

/** What the map of a floor is built by. */
export function settingsOf({
  zone,
  floor,
  seed,
  options,
}: Pick<RunWish, 'zone' | 'floor' | 'seed' | 'options'>): MapSettings {
  return {
    ...DEFAULT_MAP_SETTINGS,
    atmosphere: adventureZoneOf(zone).atmosphere,
    roomCount: options.rooms,
    trapCount: 0,
    seed: seed + floor * 7919,
  };
}

/** Has the room list its pieces by who acts first, and answers what it listed them by. */
function takeRoomOver(order: string): RoomBefore {
  const setting = DataSummarySetting.instance;
  const { sortTag, sortOrder, sortTag2nd, sortOrder2nd, sortMore, dataTag } = setting;
  const { turnOrderMode } = Config.instance;
  setting.sortTag = order;
  setting.sortOrder = 'DESC' as SortOrder;
  setting.sortTag2nd = 'name';
  setting.sortOrder2nd = 'ASC' as SortOrder;
  setting.sortMore = '';
  setting.dataTag = `HP AC ${order}`;
  Config.instance.turnOrderMode = 'initiative';
  return { sortTag, sortOrder, sortTag2nd, sortOrder2nd, sortMore, dataTag, turnOrderMode };
}

function giveRoomBack(before: RoomBefore | null): void {
  if (!before) return;
  const setting = DataSummarySetting.instance;
  setting.sortTag = before.sortTag;
  setting.sortOrder = before.sortOrder as SortOrder;
  setting.sortTag2nd = before.sortTag2nd;
  setting.sortOrder2nd = before.sortOrder2nd as SortOrder;
  setting.sortMore = before.sortMore;
  setting.dataTag = before.dataTag;
  Config.instance.turnOrderMode = before.turnOrderMode === 'faction' ? 'faction' : 'initiative';
}
