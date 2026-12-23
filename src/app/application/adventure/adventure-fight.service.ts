import { DestroyRef, inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureClockService } from '@axe/application/adventure/adventure-clock.service';
import { AdventureDeedsService } from '@axe/application/adventure/adventure-deeds.service';
import { AdventureGrowthService } from '@axe/application/adventure/adventure-growth.service';
import { AdventureIceService } from '@axe/application/adventure/adventure-ice.service';
import { AdventureLampsService } from '@axe/application/adventure/adventure-lamps.service';
import { AdventureRollsService } from '@axe/application/adventure/adventure-rolls.service';
import { AdventureStageService } from '@axe/application/adventure/adventure-stage.service';
import { AdventureTallyService } from '@axe/application/adventure/adventure-tally.service';
import { AdventureWallsService } from '@axe/application/adventure/adventure-walls.service';
import { dressFighter } from '@axe/application/adventure/battle-dress';
import { taleOf, withAgain } from '@axe/application/adventure/battle-tale';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nList, encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { GameObject } from '@axe/core/sync/game-object';
import { hardestOf } from '@axe/domain/adventure/adventure-bands';
import { LAST_FLOOR } from '@axe/domain/adventure/adventure-zone';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { partFled } from '@axe/domain/adventure/fled-foes';
import {
  AT_HAND_FEET,
  type Comer,
  comesToSound,
  comingIn,
  hearsFight,
  isAwake,
  makesOut,
} from '@axe/domain/adventure/lookout';
import { initiativeSeen } from '@axe/domain/adventure/rolls-seen';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import {
  escapedOf,
  keepBattle,
  keepCarried,
  keepFighters,
  keepStanding,
  type RunCast,
  sparedOf,
} from '@axe/domain/adventure/run-board';
import {
  readFightersKept,
  readRunBands,
  readRunFight,
  readRunGrade,
  readRunOptions,
  type RunBand,
  type RunFight,
} from '@axe/domain/adventure/run-records';
import { keepWakings } from '@axe/domain/adventure/run-remains';
import { jarredOf } from '@axe/domain/adventure/run-souls';
import { readRunTally } from '@axe/domain/adventure/run-tally';
import { ROUND_S } from '@axe/domain/adventure/run-time';
import { noteSpared, partWoken } from '@axe/domain/adventure/spared-foes';
import { twiceIn } from '@axe/domain/rules5e/acting-twice';
import { seeToAfter } from '@axe/domain/rules5e/aftermath';
import { landAll } from '@axe/domain/rules5e/aloft';
import { leaveStrewn } from '@axe/domain/rules5e/ammo';
import {
  type Battle,
  type BattleSide,
  type Fighter,
  homeOf,
  isHere,
  isTalkedOut,
  isTrapAtWork,
  isUnbeaten,
  isUp,
} from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { castAhead } from '@axe/domain/rules5e/blows';
import { budgetOf } from '@axe/domain/rules5e/encounter';
import { stockGuardians } from '@axe/domain/rules5e/guardian-bond';
import { lieInWait } from '@axe/domain/rules5e/hiding';
import { type InitiativeRoll, orderOf, rollInitiative } from '@axe/domain/rules5e/initiative';
import { swappersOf } from '@axe/domain/rules5e/initiative-swap';
import { tiedOf } from '@axe/domain/rules5e/initiative-ties';
import { isInJar, isSoulInJar } from '@axe/domain/rules5e/magic-jar';
import { settleRest } from '@axe/domain/rules5e/misty-escape';
import { countDead } from '@axe/domain/rules5e/raising';
import { clearAfterFight } from '@axe/domain/rules5e/resting';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { strainedByFight } from '@axe/domain/rules5e/sicknesses';
import { wakeMeanwhile } from '@axe/domain/rules5e/slain-rise';
import { layAsleep } from '@axe/domain/rules5e/slumber';
import { hearsSound, type Sound } from '@axe/domain/rules5e/sounds';
import { mayBeSurprised, takenBySurprise } from '@axe/domain/rules5e/surprise';
import { leaveWithFight } from '@axe/domain/rules5e/talked-into';

/** How long what hurt a band with no fight on is there to be seen before they come at the party, in ms. */
export const HARM_SEEN_MS = 1200;

/** How a fight comes about. */
export interface FightComing {
  /** Whether the party falls upon foes unaware of it. */
  readonly ambush?: boolean;
  /** Whether foes lying in wait spring out. */
  readonly sprung?: boolean;
  /** Those of the party who sleep as it begins, by their marks. */
  readonly asleep?: readonly string[];
  /** Whether bands that came to harm come at the party for it, who think no more of it where there is no fight in it. */
  readonly stung?: boolean;
}

/**
 * Fights of an adventure: who is in one, what they roll for who goes first, and the room's round handed
 * over to them. Only the seat that runs the adventure asks anything of it. How one begins, is joined and ends are deeds
 * of their own (see `AdventureDeedsService`), in the middle of which somebody may have to be asked something first.
 */
@Injectable({ providedIn: 'root' })
export class AdventureFightService {
  private readonly board = inject(AdventureBoardService);
  private readonly clock = inject(AdventureClockService);
  private readonly deeds = inject(AdventureDeedsService);
  private readonly growth = inject(AdventureGrowthService);
  private readonly lamps = inject(AdventureLampsService);
  private readonly ice = inject(AdventureIceService);
  private readonly rolls = inject(AdventureRollsService);
  private readonly stage = inject(AdventureStageService);
  private readonly tallies = inject(AdventureTallyService);
  private readonly turns = inject(TurnOrderService);
  private readonly walls = inject(AdventureWallsService);
  private readonly chat = inject(ChatMessageService);

  private hand: Draw = Math.random;

  /** What was rolled for who goes first in the fight that has just begun, until the room is shown it. */
  private rolled: readonly InitiativeRoll[] = [];

  /** What has bands that came to harm come at the party, while that is about to happen. */
  private coming: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.deeds.handle('begin', (run, { bands, ...how }) => this.settleBegin(run, bands, how));
    this.deeds.handle('join', (run, { bands, struckAt }) => this.settleJoin(run, bands, struckAt === true));
    this.deeds.handle('harmed', (run, { bands }) => this.harmed(run, bands));
    this.deeds.handle('finish', (run, { winner }) => this.settleFinish(run, winner));
    this.deeds.handle('able', (run) => this.settleAble(run));
    inject(DestroyRef).onDestroy(() => this.coming !== null && clearTimeout(this.coming));
  }

  /** Where the dice come from, for a test to load them. */
  get draw(): Draw {
    return this.deeds.drawing(this.hand);
  }

  set draw(draw: Draw) {
    this.hand = draw;
  }

  /**
   * Begins a fight between the party and some bands, with those who hear the party joining in, as many of
   * them as a fight may have at once. Everybody rolls for who goes first at once, where the adventure goes by surprise
   * the foes caught off their guard in an ambush, and otherwise whoever of the party has noticed none of those who come
   * at them. One that foes lying in wait spring out to begin is kept as such, for it to be told of as one. Those of the
   * party who sleep as it begins lie unconscious in it till they are woken (see `layAsleep`). None begins while bands
   * that came to harm are about to. One begins with no foe at all where the stone of a trap rolls at the party, for which
   * everybody nearby rolls for who goes first by the books.
   */
  begin(run: DungeonRun, bands: readonly string[], how: FightComing = {}): void {
    this.deeds.do(run, { is: 'begin', bands, ...how });
  }

  private settleBegin(run: DungeonRun, roused: readonly string[], how: FightComing): void {
    this.bringAbout(run, roused, how);
    if (how.stung && !readRunFight(run.fight)) GameObject.unwatched(() => (run.bands = JSON.stringify(calmed(run))));
  }

  private bringAbout(
    run: DungeonRun,
    roused: readonly string[],
    { ambush = false, sprung = false, asleep = [] }: FightComing
  ): void {
    const board = this.coming === null ? this.board.read(run) : null;
    if (!board || readRunFight(run.fight)) return;
    const party = board.cast.filter(({ band, fighter }) => !band && (isHere(fighter) || isInJar(fighter)));
    const met = board.cast.filter(({ band, fighter }) => band && roused.includes(band.id) && isUnbeaten(fighter));
    if (met.length < 1 && !isTrapAtWork(board.battle)) return;
    if (!party.some(({ ally, fighter }) => !ally && (isUp(fighter) || isSoulInJar(fighter)))) return;
    const bands = this.comingIn(board, roused, this.within(board, party));
    const all = [
      ...party,
      ...hostsOf(board, party),
      ...board.cast.filter(({ band, fighter }) => band && bands.includes(band.id) && isUnbeaten(fighter)),
    ];
    const sleepers = party.filter(({ mark, fighter }) => asleep.includes(mark) && isUp(fighter));
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        layAsleep(
          board.battle,
          sleepers.map(({ fighter }) => fighter)
        );
        this.enter(board, all, bands, { ambush: ambush && readRunOptions(run.options).surprise, sprung });
        for (const { piece, fighter } of sleepers) dressFighter(piece, fighter, () => true, board.words);
      })
    );
  }

  /**
   * Sees to bands that have come to harm with no fight on, at the hand of a party they had not noticed: those with
   * anybody left come at the party once there has been time to see what hurt them, and those with nobody left are
   * beaten there and then.
   */
  harmed(run: DungeonRun, bands: readonly string[]): void {
    const board = this.board.read(run);
    if (!board) return;
    const left = bands.filter((id) => board.cast.some(({ band, fighter }) => band?.id === id && isUnbeaten(fighter)));
    const isAway = (id: string): boolean =>
      board.cast.some((one) => one.band?.id === id && (!!one.fighter.escaped || isInJar(one.fighter)));
    const beaten = bands.filter((id) => !left.includes(id) && !isAway(id));
    if (beaten.length > 0) {
      const told = [encodeI18nMessage('feature.dungeonRun.said.felled')];
      GameObject.unwatched(() =>
        GameObject.batch(() => {
          told.push(...this.growth.reward(board, beaten));
          run.bands = JSON.stringify(broughtDown(run, beaten));
        })
      );
      this.chat.sendSystemNotice('adventure', encodeI18nList(told, '\n'));
      this.winOnTheLastFloor(run);
    }
    if (left.length < 1) return;
    const hurt = readRunBands(run.bands).map((band) => (left.includes(band.id) ? { ...band, stung: true } : band));
    GameObject.unwatched(() => (run.bands = JSON.stringify(hurt)));
    this.sendOn(run);
  }

  /**
   * Has the bands that came to harm come at the party in a moment, and answers whether there are any. It may be asked
   * again and again, by a seat that took the adventure over from another as by the one that saw them hurt.
   */
  sendOn(run: DungeonRun): boolean {
    if (stungOf(run).length < 1) return false;
    this.coming ??= setTimeout(() => {
      this.coming = null;
      if (DungeonRun.current() !== run || run.isPaused || run.isLost) return;
      this.begin(run, stungOf(run), { ambush: true, stung: true });
    }, HARM_SEEN_MS);
    return true;
  }

  /**
   * Brings more bands into the fight going on, each rolling for when they act: as many as it may have at
   * once of those who have made the party out, and every one that has been struck at.
   */
  join(run: DungeonRun, bands: readonly string[], { struckAt = false } = {}): void {
    if (bands.length > 0) this.deeds.do(run, { is: 'join', bands, ...(struckAt ? { struckAt } : {}) });
  }

  private settleJoin(run: DungeonRun, roused: readonly string[], struckAt: boolean): void {
    const board = this.board.read(run);
    if (!board || !readRunFight(run.fight)) return;
    const bands = struckAt ? roused : this.comingIn(board, roused);
    const entering = board.cast.filter(
      ({ band, fighter }) =>
        band &&
        !band.roused &&
        bands.includes(band.id) &&
        isUnbeaten(fighter) &&
        !board.battle.fighters.includes(fighter)
    );
    if (entering.length < 1) return;
    GameObject.unwatched(() =>
      GameObject.batch(() => this.enter(board, entering, bands, { ambush: false, sprung: false }))
    );
  }

  /**
   * Has the bands that hear something loud wake by it, and those of them it is not far to come and see what it was: into
   * the fight going on, or at the party, as many as a fight may have at once.
   */
  hear(run: DungeonRun, sounds: readonly Sound[]): void {
    const board = sounds.length > 0 ? this.board.read(run) : null;
    if (!board) return;
    const { battle, cast } = board;
    const bandsWhere = (does: (fighter: Fighter, sound: Sound) => boolean): string[] => [
      ...new Set(
        cast.flatMap(({ band, fighter }) =>
          band && !band.roused && isUp(fighter) && sounds.some((sound) => does(fighter, sound)) ? [band.id] : []
        )
      ),
    ];
    const woken = bandsWhere((fighter, sound) => hearsSound(battle, fighter, sound));
    const coming = bandsWhere((fighter, sound) => comesToSound(battle, fighter, sound));
    const bands = readRunBands(run.bands).map((band): RunBand =>
      band.mood === 'asleep' && woken.includes(band.id) ? { ...band, mood: 'guard' } : band
    );
    const text = JSON.stringify(bands);
    if (woken.length > 0 && text !== run.bands) GameObject.unwatched(() => (run.bands = text));
    if (coming.length < 1) return;
    if (readRunFight(run.fight)) this.join(run, coming);
    else this.begin(run, coming);
  }

  /**
   * Ends the fight going on, which a side has won: the room's round with it, and whatever does not outlast a fight
   * taken off the party, what they rolled for who goes first with it, who are given what it was worth where they won
   * it. A party that won sees to itself first, till nothing the fight left on it goes on turn by turn, and has the time
   * go by till one of them at least can do anything; foes on their way out of it, talked into leaving, are gone. The
   * adventure is over with one they lost, unless a spell took them out of it who will be back, with one after which none
   * of them ever will, and with the last boss there is.
   */
  finish(run: DungeonRun, winner: BattleSide): void {
    this.deeds.do(run, { is: 'finish', winner });
  }

  private settleFinish(run: DungeonRun, winner: BattleSide): void {
    const board = this.board.read(run);
    const fight = readRunFight(run.fight);
    if (!board || !fight) return;
    const isOff = winner !== 'party' && this.clock.isAwayAwhile(board);
    const won = winner === 'party' && fight.bands.length < 1 ? 'stoneStill' : `${winner}Won`;
    const told = [encodeI18nMessage(`feature.dungeonRun.said.${isOff ? 'partyAway' : won}`)];
    const party = board.cast.filter(({ band }) => !band);
    const fighters = party.map(({ fighter }) => fighter);
    const { beats, rounds } = winner === 'party' ? seeToAfter(board.battle, this.draw) : { beats: [], rounds: 0 };
    const gone = winner === 'party' ? leaveWithFight(board.battle) : [];
    if (winner === 'party') beats.push(...wakeMeanwhile(board.battle, fight.round + rounds, this.draw));
    beats.push(...landAll(board.battle));
    if (beats.length > 0) this.stage.showAtOnce(board, beats);
    const came = board.battle.fighters.filter((one) => !board.cast.some(({ fighter }) => fighter === one));
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        countDead({ ...board.battle, round: board.battle.round + rounds });
        clearAfterFight(fighters, board.battle.standing);
        this.lamps.settle(board);
        this.ice.settle(board);
        keepCarried(run, board.battle);
        for (const { piece, fighter } of party) {
          dressFighter(piece, fighter, () => true, board.words);
          const order = rulesFieldOf(piece, 'order');
          if (order) order.value = '';
        }
        for (const { piece, fighter } of board.cast)
          if (gone.includes(fighter)) dressFighter(piece, fighter, () => true, board.words);
        keepFighters(run, [...fighters, ...gone, ...came]);
        keepWakings(run, board.battle.remains);
        run.fight = '';
        run.asks = '';
        this.walls.settle(board);
        keepStanding(run, board.battle.standing);
        if (winner === 'party') told.push(...this.growth.reward(board, this.beatenIn(run, fight)));
      })
    );
    this.stopRounds();
    this.chat.sendSystemNotice('adventure', encodeI18nList(told, '\n'));
    if (winner === 'party') this.deeds.do(run, { is: 'fallen' });
    this.clock.goBy(run, (fight.round + rounds) * ROUND_S, { fought: true });
    if (winner === 'party' || isOff) this.deeds.do(run, { is: 'able' });
    else this.tallies.close(run, 'lost');
  }

  /**
   * Has the time go by after a fight till any of the party can do anything: the adventure is lost where none of them ever
   * will, and won with the last boss there is.
   */
  private settleAble(run: DungeonRun): void {
    const board = this.board.read(run);
    const waited = board && this.clock.awaitAble(board);
    if (!waited) {
      if (board) this.tallies.close(run, 'lost');
      return;
    }
    if (waited.length > 0) this.chat.sendSystemNotice('adventure', encodeI18nList(waited, '\n'));
    this.winOnTheLastFloor(run);
  }

  /**
   * The bands beaten in a fight the party won, those who got away from it, and whose souls are in a container, set
   * apart from the rest (see `partFled`).
   */
  private beatenIn(run: DungeonRun, { bands: fought }: RunFight): string[] {
    const { bands, beaten } = partFled(readRunBands(run.bands), fought, new Set([...escapedOf(run), ...jarredOf(run)]));
    run.bands = JSON.stringify(noteSpared(bands, beaten, sparedOf(run)));
    return beaten;
  }

  /**
   * Has those knocked out in a fight that is over who are up again, and those talked out of it who heed that no more, with
   * no other fight on, be foes to reckon with once more (see `partWoken`).
   */
  settleWoken({ run, cast }: AdventureBoard): void {
    const fights = (fighter: Fighter): boolean => isUnbeaten(fighter) && !isTalkedOut(fighter);
    const up = new Set(cast.flatMap(({ band, mark, fighter }) => (band && fights(fighter) ? [mark] : [])));
    const bands = partWoken(readRunBands(run.bands), up);
    if (bands) GameObject.unwatched(() => (run.bands = JSON.stringify(bands)));
  }

  /**
   * Has the bands who got away from a fight and are destroyed since, with no other fight on, be beaten as they are, as
   * one is that did not come to its resting place in time.
   */
  settleFled(run: DungeonRun): void {
    const fled = readRunBands(run.bands).filter((band) => band.fled);
    const kept = fled.length > 0 ? readFightersKept(run.fighters) : {};
    const over = fled.filter(({ pieces }) => pieces.every((mark) => kept[mark]?.dead));
    if (over.length > 0)
      this.harmed(
        run,
        over.map(({ id }) => id)
      );
  }

  /** Has the adventure over and won once the boss of the last floor there is has fallen. */
  private winOnTheLastFloor(run: DungeonRun): void {
    if (run.floor < LAST_FLOOR || this.tallies.now(run).bosses <= readRunTally(run.tally).bosses) return;
    this.tallies.close(run, 'won');
  }

  /**
   * Those of some bands that come into the fight now, the nearest to the party before the rest, and those
   * who have made the party out before those who only hear them.
   */
  private comingIn(
    { run, battle, cast }: AdventureBoard,
    roused: readonly string[],
    hearing: readonly string[] = []
  ): string[] {
    const party = cast.filter(({ band, fighter }) => !band && isHere(fighter));
    const heroes = party.map(({ fighter }) => fighter).filter(isUp);
    const going = readRunFight(run.fight);
    const comerOf = (id: string): Comer & { readonly feet: number } => {
      const watchers = cast.flatMap(({ band, fighter }) =>
        band?.id === id && isUp(fighter) ? [{ fighter, mood: band.mood }] : []
      );
      const near = (feet: number): boolean =>
        watchers.some((watcher) => heroes.some((hero) => makesOut(battle, watcher, hero, feet)));
      return {
        id,
        worth: worthOf(watchers.map(({ fighter }) => fighter)),
        isAtHand: near(AT_HAND_FEET),
        feet: Math.min(
          ...watchers.flatMap(({ fighter }) => heroes.map((hero) => feetBetween(battle.ground.grid, fighter, hero)))
        ),
      };
    };
    const inTurn = (bands: readonly string[]): Comer[] => bands.map(comerOf).sort((a, b) => a.feet - b.feet);
    return comingIn(
      [...inTurn(roused), ...inTurn(hearing.filter((id) => !roused.includes(id)))],
      going ? worthOf(battle.fighters.filter((one) => homeOf(one) === 'foes' && isUnbeaten(one))) : 0,
      budgetOf(
        party.flatMap(({ ally, fighter: { creature } }) => (ally ? [] : [creature.cr])),
        hardestOf(readRunGrade(run.grade))
      )
    );
  }

  /**
   * The bands that are awake and hear the party come to blows, by their names. Only the party is listened
   * for: foes are heard by one another all over a floor, and would come running band after band.
   */
  private within({ battle, cast }: AdventureBoard, party: readonly RunCast[]): string[] {
    const from = party.filter(({ fighter }) => isUp(fighter)).map(({ fighter }) => fighter);
    return cast.flatMap(({ band, fighter }) =>
      band &&
      !band.roused &&
      isAwake({ fighter, mood: band.mood }) &&
      hearsFight(battle, { fighter, mood: band.mood }, from)
        ? [band.id]
        : []
    );
  }

  /** Brings some of those on the floor into the fight, each with a roll for when they act. */
  private enter(
    board: AdventureBoard,
    entering: readonly RunCast[],
    bands: readonly string[],
    { ambush, sprung }: Pick<RunFight, 'ambush' | 'sprung'>
  ): void {
    const { run, battle } = board;
    const fighters = entering.map(({ fighter }) => fighter);
    const going = readRunFight(run.fight);
    const isBySurprise = !going && readRunOptions(run.options).surprise;
    const caught = isBySurprise ? this.caughtOf(battle, entering, { ambush, sprung }) : [];
    const rolls = rollInitiative(battle, fighters, caught, this.draw);
    for (const fighter of fighters) settleRest(fighter);
    if (!going) leaveStrewn(fighters);
    for (const fighter of fighters) castAhead(battle, fighter, this.draw, caught.includes(fighter));
    const strained = fighters.flatMap((fighter) => strainedByFight(battle, fighter, this.draw));
    stockGuardians({ ...battle, fighters: [...(going ? battle.fighters : []), ...fighters] }, fighters);
    this.writeInitiative(entering);
    for (const { piece, band } of entering) if (band && piece.hideInventory) piece.hideInventory = false;
    run.bands = JSON.stringify(calmed(run).map((band) => (bands.includes(band.id) ? { ...band, roused: true } : band)));
    const order = orderOf({ fighters: [...(going ? battle.fighters : []), ...fighters] }).map(({ id }) => id);
    const swaps = going ? [] : swappersOf({ fighters });
    const isToArrange = !going && (swaps.length > 0 || tiedOf({ fighters }).length > 0);
    const again = going ? [] : twiceIn(fighters);
    const begun = { bands, order, standing: battle.standing, who: '', round: 0, nth: 0, busy: false, ambush, sprung };
    const fight: RunFight = going
      ? { ...going, bands: [...going.bands, ...bands], order }
      : { ...begun, ...(isToArrange && { swaps }), ...(again.length > 0 && { again }) };
    keepBattle(run, { ...battle, fighters }, fight);
    if (!going) {
      run.asks = '';
      this.rolled = rolls;
    }
    const how = ambush ? 'ambush' : bands.length < 1 ? 'stone' : 'fight';
    this.tell(board, rolls, going ? 'joined' : how, ambush ? [] : caught);
    if (strained.length > 0) this.stage.showAtOnce(board, strained);
  }

  /**
   * Those a fight that begins takes by surprise: the foes in an ambush; and otherwise the party, as far as they notice
   * none of those coming at them. Foes that spring out of where they lay in wait hid there as well as they could, and
   * are in plain sight from then on.
   */
  private caughtOf(
    battle: Battle,
    entering: readonly RunCast[],
    { ambush, sprung }: Pick<RunFight, 'ambush' | 'sprung'>
  ): Fighter[] {
    const foes = entering.flatMap(({ band, fighter }) => (band ? [fighter] : []));
    if (ambush) return foes.filter(mayBeSurprised);
    if (sprung) for (const foe of foes) lieInWait(battle, foe, this.draw);
    const heroes = entering.flatMap(({ band, fighter }) => (band ? [] : [fighter]));
    const caught = takenBySurprise(battle, heroes, foes);
    if (sprung) for (const foe of foes) foe.hidden = undefined;
    return caught;
  }

  /** Writes on the pieces of some of a fight what they go by for who acts first. */
  writeInitiative(cast: readonly RunCast[]): void {
    for (const { piece, fighter } of cast) {
      const order = rulesFieldOf(piece, 'order');
      if (order) order.value = fighter.initiative;
    }
  }

  private tell(
    board: AdventureBoard,
    rolls: readonly InitiativeRoll[],
    what: 'fight' | 'ambush' | 'joined' | 'stone',
    caught: readonly Fighter[]
  ): void {
    const words = board.words.said();
    const lines = [...rolls]
      .sort((a, b) => b.total - a.total)
      .map(({ who, with: others = [], faces, bonus, total, again }) => {
        const names = [who, ...others].map((one) => this.board.saidName(board, one));
        const line = encodeI18nMessage('feature.dungeonRun.said.initiative', {
          name:
            names.length > 1 ? encodeI18nList(names, encodeI18nMessage('feature.dungeonRun.rules.comma')) : names[0],
          total,
          roll: `${faces.join('/')}${bonus < 0 ? '−' : '+'}${Math.abs(bonus)}`,
        });
        return withAgain(line, again, words);
      });
    const heads = [encodeI18nMessage(`feature.dungeonRun.said.${what}`)];
    if (what === 'ambush') heads.push(words.ambushed(board.shelf.edition));
    if (caught.length > 0) {
      const comma = encodeI18nMessage('feature.dungeonRun.rules.comma');
      const who = caught.map(({ id }) => this.board.saidName(board, id));
      const how = board.shelf.edition === '5.1' ? 'still' : 'slow';
      heads.push(encodeI18nMessage(`feature.dungeonRun.rules.caught.${how}`, { who: encodeI18nList(who, comma) }));
    }
    const names = {
      nameOf: (id: string) => this.board.saidName(board, id),
      isHero: (id: string) => board.cast.some(({ mark, band }) => mark === id && !band),
      words,
    };
    const came = rolls.flatMap(({ came = [] }) => came.map((beat) => taleOf({ head: beat, then: [] }, names)));
    this.chat.sendSystemNotice('adventure', encodeI18nList([...heads, ...lines, ...came], '\n'));
  }

  /**
   * Shows the room the dice rolled for who goes first in the fight that has just begun, and answers how long they are
   * to be watched, in ms. It is nothing for a seat that did not roll them, having taken the adventure over since.
   */
  showOrder(run: DungeonRun): number {
    const board = this.board.read(run);
    const rolls = this.rolled.map(initiativeSeen);
    this.rolled = [];
    return board ? this.rolls.test(board, rolls) : 0;
  }

  /** Puts an end to the rounds going on, saying nothing of it in a room that has none. */
  stopRounds(): void {
    if (this.turns.phase !== 'idle') this.turns.reset({ trusted: true });
  }

  /**
   * Hands the room's round over to the fight: the first round begun, and the first turn given. Nobody changes places in
   * the order from then on.
   */
  startRounds(): void {
    const run = DungeonRun.current();
    const { swaps, ...fight } = (run && readRunFight(run.fight)) ?? {};
    if (run && swaps) GameObject.unwatched(() => (run.fight = JSON.stringify(fight)));
    this.turns.next();
    if (!this.turns.currentIdentifier) this.turns.next();
  }
}

/** The foes whose bodies some of the party are in, who are in a fight along with those, as they may be back in them. */
function hostsOf({ cast }: AdventureBoard, party: readonly RunCast[]): RunCast[] {
  const hosts = new Set(party.map(({ fighter }) => fighter.outside?.host));
  return cast.filter(({ mark, band }) => band && hosts.has(mark));
}

/** The bands that came to harm and have yet to come at the party for it, by their names. */
function stungOf(run: DungeonRun): string[] {
  return readRunBands(run.bands).flatMap(({ id, stung, roused }) => (stung && !roused ? [id] : []));
}

/** The bands of a floor with none of some of them on the run any more, being beaten. */
function broughtDown(run: DungeonRun, beaten: readonly string[]): RunBand[] {
  return readRunBands(run.bands).map(({ fled, ...band }) =>
    fled && !beaten.includes(band.id) ? { ...band, fled } : band
  );
}

/** The bands of a floor with none of them about to come at the party. */
function calmed(run: DungeonRun): RunBand[] {
  return readRunBands(run.bands).map(({ stung: _stung, ...band }) => band);
}

function worthOf(foes: readonly Fighter[]): number {
  return foes.reduce((sum, { creature }) => sum + creature.xp, 0);
}
