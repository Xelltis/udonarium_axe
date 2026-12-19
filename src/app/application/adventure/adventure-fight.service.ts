import { DestroyRef, inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureClockService } from '@axe/application/adventure/adventure-clock.service';
import { AdventureGrowthService } from '@axe/application/adventure/adventure-growth.service';
import { AdventureRollsService } from '@axe/application/adventure/adventure-rolls.service';
import { AdventureTallyService } from '@axe/application/adventure/adventure-tally.service';
import { dressFighter } from '@axe/application/adventure/battle-dress';
import { withAgain } from '@axe/application/adventure/battle-tale';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nList, encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { GameObject } from '@axe/core/sync/game-object';
import { hardestOf } from '@axe/domain/adventure/adventure-bands';
import { LAST_FLOOR } from '@axe/domain/adventure/adventure-zone';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { AT_HAND_FEET, type Comer, comingIn, hearsFight, makesOut } from '@axe/domain/adventure/lookout';
import { initiativeSeen } from '@axe/domain/adventure/rolls-seen';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { keepBattle, keepFighters, type RunCast } from '@axe/domain/adventure/run-board';
import {
  readRunBands,
  readRunFight,
  readRunGrade,
  readRunOptions,
  type RunBand,
  type RunFight,
} from '@axe/domain/adventure/run-records';
import { readRunTally } from '@axe/domain/adventure/run-tally';
import { ROUND_S } from '@axe/domain/adventure/run-time';
import { type BattleSide, type Fighter, homeOf, isUp } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { castAhead } from '@axe/domain/rules5e/blows';
import { budgetOf } from '@axe/domain/rules5e/encounter';
import { type InitiativeRoll, orderOf, rollInitiative } from '@axe/domain/rules5e/initiative';
import { clearAfterFight } from '@axe/domain/rules5e/resting';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** How long what hurt a band with no fight on is there to be seen before they come at the party, in ms. */
export const HARM_SEEN_MS = 1200;

/**
 * Fights of an adventure: who is in one, what they roll for who goes first, and the room's round handed
 * over to them. Only the seat that runs the adventure asks anything of it.
 */
@Injectable({ providedIn: 'root' })
export class AdventureFightService {
  private readonly board = inject(AdventureBoardService);
  private readonly clock = inject(AdventureClockService);
  private readonly growth = inject(AdventureGrowthService);
  private readonly rolls = inject(AdventureRollsService);
  private readonly tallies = inject(AdventureTallyService);
  private readonly turns = inject(TurnOrderService);
  private readonly chat = inject(ChatMessageService);

  /** Where the dice come from, for a test to load them. */
  draw: Draw = Math.random;

  /** What was rolled for who goes first in the fight that has just begun, until the room is shown it. */
  private rolled: readonly InitiativeRoll[] = [];

  /** What has bands that came to harm come at the party, while that is about to happen. */
  private coming: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.coming !== null && clearTimeout(this.coming));
  }

  /**
   * Begins a fight between the party and some bands, with those who hear the party joining in, as many of
   * them as a fight may have at once. Everybody rolls for who goes first at once, the foes the worse for it
   * in an ambush, where the adventure goes by those. One that foes lying in wait spring out to begin is kept
   * as such, for it to be told of as one. None begins while bands that came to harm are about to.
   */
  begin(run: DungeonRun, roused: readonly string[], { ambush = false, sprung = false } = {}): void {
    const board = this.coming === null ? this.board.read(run) : null;
    if (!board || readRunFight(run.fight)) return;
    const party = board.cast.filter(({ band, fighter }) => !band && !fighter.dead);
    const met = board.cast.filter(({ band, fighter }) => band && roused.includes(band.id) && isUp(fighter));
    if (met.length < 1 || !party.some(({ fighter }) => isUp(fighter))) return;
    const bands = this.comingIn(board, roused, this.within(board, party));
    const all = [
      ...party,
      ...board.cast.filter(({ band, fighter }) => band && bands.includes(band.id) && isUp(fighter)),
    ];
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        this.enter(board, all, bands, { ambush: ambush && readRunOptions(run.options).surprise, sprung });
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
    const left = bands.filter((id) => board.cast.some(({ band, fighter }) => band?.id === id && isUp(fighter)));
    const beaten = bands.filter((id) => !left.includes(id));
    if (beaten.length > 0) {
      const told = [encodeI18nMessage('feature.dungeonRun.said.felled')];
      GameObject.unwatched(() => GameObject.batch(() => told.push(...this.growth.reward(board, beaten))));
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
      this.begin(run, stungOf(run), { ambush: true });
      if (!readRunFight(run.fight)) GameObject.unwatched(() => (run.bands = JSON.stringify(calmed(run))));
    }, HARM_SEEN_MS);
    return true;
  }

  /**
   * Brings more bands into the fight going on, each rolling for when they act: as many as it may have at
   * once of those who have made the party out, and every one that has been struck at.
   */
  join(run: DungeonRun, roused: readonly string[], { struckAt = false } = {}): void {
    const board = this.board.read(run);
    if (!board || roused.length < 1 || !readRunFight(run.fight)) return;
    const bands = struckAt ? roused : this.comingIn(board, roused);
    const entering = board.cast.filter(
      ({ band, fighter }) => band && !band.roused && bands.includes(band.id) && isUp(fighter)
    );
    if (entering.length < 1) return;
    GameObject.unwatched(() =>
      GameObject.batch(() => this.enter(board, entering, bands, { ambush: false, sprung: false }))
    );
  }

  /**
   * Ends the fight going on, which a side has won: the room's round with it, and whatever does not outlast
   * a fight taken off the party, what they rolled for who goes first with it, who are given what it was
   * worth where they won it. The adventure is over with one they lost, and with the last boss there is.
   */
  finish(run: DungeonRun, winner: BattleSide): void {
    const board = this.board.read(run);
    const fight = readRunFight(run.fight);
    if (!board || !fight) return;
    const told = [encodeI18nMessage(`feature.dungeonRun.said.${winner}Won`)];
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        const party = board.cast.filter(({ band }) => !band);
        const fighters = party.map(({ fighter }) => fighter);
        for (const { piece, fighter } of party) {
          clearAfterFight(fighter, fighters);
          dressFighter(piece, fighter, () => true, board.words);
          const order = rulesFieldOf(piece, 'order');
          if (order) order.value = '';
        }
        keepFighters(run, fighters);
        run.fight = '';
        if (winner === 'party') told.push(...this.growth.reward(board, fight.bands));
      })
    );
    if (winner === 'party') told.push(...this.clock.fallen(board));
    this.clock.pass(board, fight.round * ROUND_S, { wears: false });
    this.stopRounds();
    this.chat.sendSystemNotice('adventure', encodeI18nList(told, '\n'));
    if (winner === 'foes') this.tallies.close(run, 'lost');
    else this.winOnTheLastFloor(run);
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
    const party = cast.filter(({ band, fighter }) => !band && !fighter.dead).map(({ fighter }) => fighter);
    const heroes = party.filter(isUp);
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
      going ? worthOf(battle.fighters.filter((one) => homeOf(one) === 'foes' && isUp(one))) : 0,
      budgetOf(
        party.map(({ creature }) => creature.cr),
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
      band && !band.roused && band.mood !== 'asleep' && hearsFight(battle, { fighter, mood: band.mood }, from)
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
    const rolls = rollInitiative(battle, fighters, ambush ? 'foes' : null, this.draw);
    for (const fighter of fighters) castAhead(battle, fighter, this.draw);
    for (const { piece, fighter, band } of entering) {
      const order = rulesFieldOf(piece, 'order');
      if (order) order.value = fighter.initiative;
      if (band && piece.hideInventory) piece.hideInventory = false;
    }
    run.bands = JSON.stringify(calmed(run).map((band) => (bands.includes(band.id) ? { ...band, roused: true } : band)));
    const going = readRunFight(run.fight);
    const order = orderOf({ fighters: [...(going ? battle.fighters : []), ...fighters] }).map(({ id }) => id);
    const fight: RunFight = going
      ? { ...going, bands: [...going.bands, ...bands], order }
      : { bands, order, standing: [], who: '', round: 0, nth: 0, busy: false, ambush, sprung };
    keepBattle(run, { ...battle, fighters }, fight);
    if (!going) this.rolled = rolls;
    this.tell(board, rolls, going ? 'joined' : ambush ? 'ambush' : 'fight');
  }

  private tell(board: AdventureBoard, rolls: readonly InitiativeRoll[], what: 'fight' | 'ambush' | 'joined'): void {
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
    this.chat.sendSystemNotice('adventure', encodeI18nList([...heads, ...lines], '\n'));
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

  /** Hands the room's round over to the fight: the first round begun, and the first turn given. */
  startRounds(): void {
    this.turns.next();
    if (!this.turns.currentIdentifier) this.turns.next();
  }
}

/** The bands that came to harm and have yet to come at the party for it, by their names. */
function stungOf(run: DungeonRun): string[] {
  return readRunBands(run.bands).flatMap(({ id, stung, roused }) => (stung && !roused ? [id] : []));
}

/** The bands of a floor with none of them about to come at the party. */
function calmed(run: DungeonRun): RunBand[] {
  return readRunBands(run.bands).map(({ stung: _stung, ...band }) => band);
}

function worthOf(foes: readonly Fighter[]): number {
  return foes.reduce((sum, { creature }) => sum + creature.xp, 0);
}
