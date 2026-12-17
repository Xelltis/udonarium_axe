import { inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureGrowthService } from '@axe/application/adventure/adventure-growth.service';
import { dressFighter } from '@axe/application/adventure/battle-dress';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nList, encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { GameObject } from '@axe/core/sync/game-object';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { hearsFight } from '@axe/domain/adventure/lookout';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { keepBattle, keepFighters, type RunCast } from '@axe/domain/adventure/run-board';
import { readRunBands, readRunFight, readRunOptions, type RunFight } from '@axe/domain/adventure/run-records';
import { clearAfterFight } from '@axe/domain/rules5e/adventurers';
import { type BattleSide, isUp } from '@axe/domain/rules5e/battle';
import { type InitiativeRoll, orderOf, rollInitiative } from '@axe/domain/rules5e/initiative';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/**
 * Fights of an adventure: who is in one, what they roll for who goes first, and the room's round handed
 * over to them. Only the seat that runs the adventure asks anything of it.
 */
@Injectable({ providedIn: 'root' })
export class AdventureFightService {
  private readonly board = inject(AdventureBoardService);
  private readonly growth = inject(AdventureGrowthService);
  private readonly turns = inject(TurnOrderService);
  private readonly chat = inject(ChatMessageService);

  /** Where the dice come from, for a test to load them. */
  draw: Draw = Math.random;

  /**
   * Begins a fight between the party and some bands, with those who hear the party joining in. Everybody
   * rolls for who goes first at once, the foes the worse for it in an ambush, where the adventure goes by those.
   */
  begin(run: DungeonRun, roused: readonly string[], { ambush = false } = {}): void {
    const board = this.board.read(run);
    if (!board || readRunFight(run.fight)) return;
    const party = board.cast.filter(({ band, fighter }) => !band && !fighter.dead);
    const met = board.cast.filter(({ band, fighter }) => band && roused.includes(band.id) && isUp(fighter));
    if (met.length < 1 || !party.some(({ fighter }) => isUp(fighter))) return;
    const bands = [...new Set([...roused, ...this.within(board, party)])];
    const all = [
      ...party,
      ...board.cast.filter(({ band, fighter }) => band && bands.includes(band.id) && isUp(fighter)),
    ];
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        this.enter(board, all, bands, ambush && readRunOptions(run.options).surprise);
      })
    );
  }

  /** Brings more bands into the fight going on, each rolling for when they act. */
  join(run: DungeonRun, roused: readonly string[]): void {
    const board = this.board.read(run);
    if (!board || roused.length < 1 || !readRunFight(run.fight)) return;
    const entering = board.cast.filter(
      ({ band, fighter }) => band && !band.roused && roused.includes(band.id) && isUp(fighter)
    );
    if (entering.length < 1) return;
    GameObject.unwatched(() => GameObject.batch(() => this.enter(board, entering, roused, false)));
  }

  /**
   * Ends the fight going on, which a side has won: the room's round with it, and whatever does not outlast
   * a fight taken off the party, who are given what it was worth where they won it. Who goes first the
   * next time is rolled for anew.
   */
  finish(run: DungeonRun, winner: BattleSide): void {
    const board = this.board.read(run);
    const fight = readRunFight(run.fight);
    if (!board || !fight) return;
    const told = [encodeI18nMessage(`feature.dungeonRun.said.${winner}Won`)];
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        const party = board.cast.filter(({ band }) => !band);
        for (const { piece, fighter } of party) {
          clearAfterFight(fighter);
          dressFighter(piece, fighter, () => true, board.words);
          const initiative = rulesFieldOf(piece, 'initiative');
          if (initiative) initiative.value = fighter.creature.initiative;
        }
        keepFighters(
          run,
          party.map(({ fighter }) => fighter)
        );
        run.fight = '';
        if (winner === 'party') told.push(...this.growth.reward(board, fight.bands));
      })
    );
    this.stopRounds();
    this.chat.sendSystemNotice('adventure', encodeI18nList(told, '\n'));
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
  private enter(board: AdventureBoard, entering: readonly RunCast[], bands: readonly string[], ambush: boolean): void {
    const { run, battle } = board;
    const fighters = entering.map(({ fighter }) => fighter);
    const rolls = rollInitiative(battle, fighters, ambush ? 'foes' : null, this.draw);
    for (const { piece, fighter, band } of entering) {
      const initiative = rulesFieldOf(piece, 'initiative');
      if (initiative) initiative.value = fighter.initiative;
      if (band && piece.hideInventory) piece.hideInventory = false;
    }
    run.bands = JSON.stringify(
      readRunBands(run.bands).map((band) => (bands.includes(band.id) ? { ...band, roused: true } : band))
    );
    const going = readRunFight(run.fight);
    const order = orderOf({ fighters: [...(going ? battle.fighters : []), ...fighters] }).map(({ id }) => id);
    const fight: RunFight = going
      ? { ...going, bands: [...going.bands, ...bands], order }
      : { bands, order, standing: [], who: '', round: 0, nth: 0, busy: false, ambush };
    keepBattle(run, { ...battle, fighters }, fight);
    this.tell(board, rolls, going ? 'joined' : ambush ? 'ambush' : 'fight');
  }

  private tell(board: AdventureBoard, rolls: readonly InitiativeRoll[], what: 'fight' | 'ambush' | 'joined'): void {
    const lines = [...rolls]
      .sort((a, b) => b.total - a.total)
      .map(({ who, faces, bonus, total }) =>
        encodeI18nMessage('feature.dungeonRun.said.initiative', {
          name: this.board.saidName(board, who),
          total,
          roll: `${faces.join('/')}${bonus < 0 ? '−' : '+'}${Math.abs(bonus)}`,
        })
      );
    const heads = [encodeI18nMessage(`feature.dungeonRun.said.${what}`)];
    if (what === 'ambush') heads.push(board.words.said().ambushed(board.shelf.edition));
    this.chat.sendSystemNotice('adventure', encodeI18nList([...heads, ...lines], '\n'));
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
