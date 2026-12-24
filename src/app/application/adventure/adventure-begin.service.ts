import { inject, Injectable } from '@angular/core';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureCalledService } from '@axe/application/adventure/adventure-called.service';
import { bringHero, type CastTools, makeHeroes } from '@axe/application/adventure/adventure-cast';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import {
  AdventureFloorService,
  type BuiltFloor,
  type FloorProgress,
} from '@axe/application/adventure/adventure-floor.service';
import { AdventureSeatService } from '@axe/application/adventure/adventure-seat.service';
import { growSheet, takeOrderItemAway } from '@axe/application/adventure/adventure-sheet';
import { AdventureTallyService } from '@axe/application/adventure/adventure-tally.service';
import { dressFighter, undressFighter } from '@axe/application/adventure/battle-dress';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { emitSelectGameTable } from '@axe/core/event/domain-events';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import type { AdventureZoneId } from '@axe/domain/adventure/adventure-zone';
import { bringThingsBack, putThingsAway } from '@axe/domain/adventure/away-things';
import { type BroughtPiece, giveBackPiece, readBrought, takeDownPiece } from '@axe/domain/adventure/brought';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { goldSetOutWith, goodsSetOutWith } from '@axe/domain/adventure/goods-at-first';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { readRulesKey } from '@axe/domain/adventure/rules-key';
import { packUnder } from '@axe/domain/adventure/run-armour';
import { readRunBegan, type ReadyHero, type RunBegan } from '@axe/domain/adventure/run-began';
import {
  creatureClad,
  keepCamp,
  keepCarried,
  keepFighters,
  keepPouch,
  keepRested,
  keepStands,
} from '@axe/domain/adventure/run-board';
import { readRunCamp } from '@axe/domain/adventure/run-camp';
import { readRunPouch, type RunPouch } from '@axe/domain/adventure/run-pouch';
import {
  readMarks,
  readRoomBefore,
  readRunBands,
  readRunGrade,
  readRunOptions,
  type RoomBefore,
  type RunOptions,
} from '@axe/domain/adventure/run-records';
import { foesOf, heroesOf } from '@axe/domain/adventure/run-sides';
import { dayOf, FRESH_RUN_TIME } from '@axe/domain/adventure/run-time';
import { kitGained, kitInto } from '@axe/domain/adventure/starting-kit';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataSummarySetting, type SortOrder } from '@axe/domain/data/data-summary-setting';
import { readGameClock, writeGameClock } from '@axe/domain/game-clock/game-clock';
import { Party, PARTY_COLORS } from '@axe/domain/party/party';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { xpAtLevel } from '@axe/domain/rules5e/adventurers';
import type { EncounterGrade } from '@axe/domain/rules5e/encounter-grades';
import { FRESH_LARDER } from '@axe/domain/rules5e/fare';
import { setOutLit } from '@axe/domain/rules5e/lamp-deeds';
import { NO_LIGHTS } from '@axe/domain/rules5e/lamps';
import { asRulesEdition, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { markForScenes, piecesByKey } from '@axe/domain/scene/scene-cast';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';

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

/**
 * Begins an adventure and ends it: the party made ready and brought to its first floor, and what stood about
 * the room's tables put away; and at the end all of it taken back, and the room where it was.
 *
 * Nothing here is taken back by undo: an adventure is ended, not undone.
 */
@Injectable({ providedIn: 'root' })
export class AdventureBeginService {
  private readonly boards = inject(AdventureBoardService);
  private readonly called = inject(AdventureCalledService);
  private readonly floors = inject(AdventureFloorService);
  private readonly fights = inject(AdventureFightService);
  private readonly tallies = inject(AdventureTallyService);
  private readonly seat = inject(AdventureSeatService);
  private readonly store = inject(ObjectStore);
  private readonly t = inject(TRANSLATE_FN);

  /**
   * Begins the adventure asked for, ending the one the room is on, and answers it. Where another seat
   * begins one while this one is still at building the floor, it is theirs the room goes on, and this
   * seat answers that. Rejects where the rules or the pictures could not be read, with the room as it was.
   */
  async begin(wish: RunWish, onProgress?: FloorProgress): Promise<DungeonRun> {
    const before = DungeonRun.current();
    const tools = await this.floors.toolsOf(wish.edition);
    await this.boards.prepareBook(wish.edition);
    const floor = await this.floors.build(wish, onProgress);
    if (wish.heroes.length < 1 && this.ownOf(wish).length < 1) {
      this.floors.discard(floor);
      throw new Error('there is nobody left to go down');
    }

    const going = DungeonRun.current();
    if (going && going !== before) {
      this.floors.discard(floor);
      return going;
    }
    const home = going?.home ?? TableSelecter.instance.viewTable;
    if (going) this.end(going);
    const run = GameObject.unwatched(() => GameObject.batch(() => this.people(wish, floor, home, tools)));
    this.floors.enter(run);
    return run;
  }

  /**
   * Begins an adventure anew, with those who went down and where they went down to as it was begun: the same
   * floors by the same seed, others by another. Those somebody brought of their own are whole again.
   */
  async beginAgain(run: DungeonRun, seed: number, onProgress?: FloorProgress): Promise<DungeonRun> {
    const { zone, floor, heroes, own: marks } = readRunBegan(run.began);
    const named = piecesByKey(this.store.getObjects<GameCharacter>(GameCharacter));
    const own = marks.flatMap((mark) => named.get(mark) ?? []);
    const next = await this.begin(
      {
        zone,
        floor,
        seed,
        edition: asRulesEdition(run.edition),
        grade: readRunGrade(run.grade),
        options: readRunOptions(run.options),
        heroes,
        own: own.map(({ identifier }) => identifier),
      },
      onProgress
    );
    GameObject.unwatched(() => own.forEach(makeWhole));
    return next;
  }

  /**
   * Ends an adventure: its foes, its ready heroes and its floor go, and the room is as it was before. Those
   * somebody brought of their own go back where they stood, with the hit points they came out with. What
   * became of one that was left before it was over is told to the room.
   */
  end(run: DungeonRun): void {
    if (!run.end) this.tallies.tell(run, 'left');
    GameObject.unwatched(() => {
      const floor = run.table;
      const home = run.home ?? this.store.getObjects(GameTable).find((table) => table !== floor) ?? null;
      GameObject.batch(() => {
        const named = piecesByKey(this.store.getObjects<GameCharacter>(GameCharacter));
        const brought = new Map(readBrought(run.brought).map((one) => [one.mark, one]));
        this.called.unshapeAll(run);
        const marks = [
          ...readMarks(run.heroes),
          ...readMarks(run.allies),
          ...readRunBands(run.bands).flatMap(({ pieces }) => pieces),
        ];
        for (const mark of marks) {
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
      if (floor && home && !readRunOptions(run.options).keepsFloors) this.floors.remove(floor);
      run.destroy();
    });
  }

  private sendBack(piece: GameCharacter, before: BroughtPiece): void {
    undressFighter(piece);
    takeOrderItemAway(piece);
    giveBackPiece(piece, before);
  }

  /**
   * Gives each of the party the rules made what one of their level begins with that is magic: on them what
   * they wear of it, written on their sheets, and the rest in the pouch they share, with what each of them sets out
   * with that is not and the gold beside that.
   */
  private outfit(run: DungeonRun, heroes: readonly GameCharacter[], { shelf, words, t }: CastTools): void {
    const party = heroes.flatMap((piece) => {
      const key = readRulesKey(piece.rulesKey);
      return key ? [{ key, creature: 'own' in key ? undefined : shelf.creatureOf(key) }] : [];
    });
    let pouch: RunPouch = {
      ...readRunPouch(run.pouch),
      attuned: {},
      gold: goldSetOutWith(party, shelf.edition),
      goods: goodsSetOutWith(party, shelf.edition),
    };
    for (const piece of heroes) {
      const key = readRulesKey(piece.rulesKey);
      const bare = key && 'role' in key && key.seed !== undefined ? shelf.creatureOf(key) : undefined;
      if (!key || !('role' in key) || key.seed === undefined || !bare) continue;
      const kit = kitGained({ creature: bare, seed: key.seed, worn: [] }, [0, key.level], shelf.edition, shelf.spells);
      pouch = kitInto(pouch, piece.sceneKey, kit, shelf.edition);
      keepStands(run, piece.sceneKey, kit, shelf.edition);
      if (kit.worn.length < 1) continue;
      const { pack, off } = packUnder(bare.arms?.pack ?? { weapons: [] }, kit.worn);
      const now = off.length > 0 ? { ...key, pack } : key;
      const geared = creatureClad(shelf, now, { gear: kit.worn });
      if (geared) growSheet(piece, bare, geared, { key: now, t, words });
    }
    keepPouch(run, pouch);
  }

  /** Has one of a party that has just come to its first floor hold a light there, where none of them has one already. */
  private lightTheWay(run: DungeonRun): void {
    const board = this.boards.read(run);
    if (!board) return;
    setOutLit(board.battle);
    keepFighters(run, board.battle.fighters);
    keepCarried(run, board.battle);
    for (const { piece, fighter } of board.cast)
      if (fighter.lamp) dressFighter(piece, fighter, () => true, board.words);
  }

  private ownOf({ own }: RunWish): GameCharacter[] {
    return own.flatMap((identifier) => {
      const piece = this.store.get(identifier);
      return piece instanceof GameCharacter ? [piece] : [];
    });
  }

  private people(wish: RunWish, floor: BuiltFloor, home: GameTable | null, tools: CastTools): DungeonRun {
    const run = new DungeonRun();
    run.homeIdentifier = home?.identifier ?? '';
    run.zone = wish.zone;
    run.floor = wish.floor;
    run.seed = wish.seed;
    run.edition = wish.edition;
    run.grade = wish.grade;
    run.options = JSON.stringify(wish.options);
    run.startedBy = PeerCursor.myCursor?.userId ?? '';
    run.startedAt = Date.now();
    run.clock = run.startedAt;
    this.seat.claim(run);

    this.gather(heroesOf(run), 'heroes', PARTY_COLORS[0]).players = this.playersHere().join(' ');
    this.gather(foesOf(run), 'foes', PARTY_COLORS[1]);

    const own = this.ownOf(wish);
    const marks = markForScenes(own, this.store.getObjects<GameCharacter>(GameCharacter));
    run.brought = JSON.stringify(own.map((piece, index) => takeDownPiece(piece, marks[index])));
    run.began = JSON.stringify({
      zone: wish.zone,
      floor: wish.floor,
      heroes: wish.heroes,
      own: marks,
    } satisfies RunBegan);
    for (const piece of own) bringHero(piece, heroesOf(run), tools);
    const heroes = [...own, ...makeHeroes(wish.heroes, heroesOf(run), tools)];
    putThingsAway(heroes);

    const party = markForScenes(heroes, this.store.getObjects<GameCharacter>(GameCharacter));
    run.heroes = JSON.stringify(party);
    keepRested(run, party);
    const readyLevels = wish.heroes.map(({ level }) => level);
    run.xp = readyLevels.length > 0 ? xpAtLevel(Math.min(...readyLevels)) : 0;
    this.outfit(run, heroes, tools);
    keepCamp(run, { ...readRunCamp(run.camp), larder: FRESH_LARDER, lights: NO_LIGHTS });
    this.floors.settle(run, floor, heroes, tools);
    run.before = JSON.stringify(takeRoomOver(this.t('feature.dungeonRun.sheet.order')));
    run.initialize();
    if (!heroes.some(({ lightEnabled }) => lightEnabled)) this.lightTheWay(run);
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

function makeWhole(piece: GameCharacter): void {
  const hp = rulesFieldOf(piece, 'hp');
  if (hp) hp.currentValue = hp.value;
}

/**
 * Has the room list its pieces by who acts first, and its clock tell the hours of the adventure from the
 * first morning, and answers what it listed them by and how its clock stood.
 */
function takeRoomOver(order: string): RoomBefore {
  const setting = DataSummarySetting.instance;
  const { sortTag, sortOrder, sortTag2nd, sortOrder2nd, sortMore, dataTag } = setting;
  const { turnOrderMode, gameClock } = Config.instance;
  setting.sortTag = order;
  setting.sortOrder = 'DESC' as SortOrder;
  setting.sortTag2nd = 'name';
  setting.sortOrder2nd = 'ASC' as SortOrder;
  setting.sortMore = '';
  setting.dataTag = `HP AC ${order}`;
  Config.instance.turnOrderMode = 'initiative';
  const { day, minutes } = dayOf(FRESH_RUN_TIME.now);
  Config.instance.gameClock = { ...gameClock, mode: 'hours', day, minutes };
  return {
    sortTag,
    sortOrder,
    sortTag2nd,
    sortOrder2nd,
    sortMore,
    dataTag,
    turnOrderMode,
    gameClock: writeGameClock(gameClock),
  };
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
  if (before.gameClock) Config.instance.gameClock = readGameClock(before.gameClock);
}
