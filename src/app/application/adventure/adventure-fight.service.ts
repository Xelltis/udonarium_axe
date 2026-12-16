import { inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nList, encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { GameObject } from '@axe/core/sync/game-object';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { hearsFight } from '@axe/domain/adventure/lookout';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { keepBattle, type RunCast } from '@axe/domain/adventure/run-board';
import { readRunBands, readRunFight, readRunOptions, type RunFight } from '@axe/domain/adventure/run-records';
import { isUp } from '@axe/domain/rules5e/battle';
import { type InitiativeRoll, orderOf, rollInitiative } from '@axe/domain/rules5e/initiative';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** How long the start of a fight is told of over the table, before the first turn is taken. */
export const FIGHT_TOLD_MS = 1200;

/**
 * Fights of an adventure: who is in one, what they roll for who goes first, and the room's round handed
 * over to them. Only the seat that runs the adventure asks anything of it.
 */
@Injectable({ providedIn: 'root' })
export class AdventureFightService {
  private readonly board = inject(AdventureBoardService);
  private readonly turns = inject(TurnOrderService);
  private readonly chat = inject(ChatMessageService);

  /** Where the dice come from, for a test to load them. */
  draw: Draw = Math.random;

  /**
   * Begins a fight between the party and some bands, with those who hear it joining in. Everybody rolls
   * for who goes first at once, a side `caught` off its guard the worse for it.
   */
  begin(run: DungeonRun, roused: readonly string[], caught: 'party' | 'foes' | null = null): void {
    const board = this.board.read(run);
    if (!board || readRunFight(run.fight)) return;
    const party = board.cast.filter(({ band, fighter }) => !band && !fighter.dead);
    const met = board.cast.filter(({ band, fighter }) => band && roused.includes(band.id) && isUp(fighter));
    if (met.length < 1 || !party.some(({ fighter }) => isUp(fighter))) return;
    const bands = [...new Set([...roused, ...this.within(board, [...party, ...met])])];
    const all = [
      ...party,
      ...board.cast.filter(({ band, fighter }) => band && bands.includes(band.id) && isUp(fighter)),
    ];
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        this.enter(board, all, bands, readRunOptions(run.options).surprise ? caught : null);
      })
    );
  }

  /** The bands that are in earshot of a fight and awake, by their names. */
  private within({ battle, cast }: AdventureBoard, fighting: readonly RunCast[]): string[] {
    const from = fighting.map(({ fighter }) => fighter);
    return cast.flatMap(({ band, fighter }) =>
      band && !band.roused && !from.includes(fighter) && band.mood !== 'asleep'
        ? hearsFight(battle, { fighter, mood: band.mood }, from)
          ? [band.id]
          : []
        : []
    );
  }

  /** Brings some of those on the floor into the fight, each with a roll for when they act. */
  private enter(
    { run, battle }: AdventureBoard,
    entering: readonly RunCast[],
    bands: readonly string[],
    caught: 'party' | 'foes' | null
  ): void {
    const fighters = entering.map(({ fighter }) => fighter);
    const rolls = rollInitiative(battle, fighters, caught, this.draw);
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
      : { bands, order, standing: [], turn: 0, who: '' };
    keepBattle(run, { ...battle, fighters }, fight);
    this.tell(entering, rolls, going === null);
  }

  private tell(entering: readonly RunCast[], rolls: readonly InitiativeRoll[], begins: boolean): void {
    const nameOf = new Map(entering.map(({ mark, piece }) => [mark, piece.name]));
    const lines = [...rolls]
      .sort((a, b) => b.total - a.total)
      .map(({ who, faces, bonus, total }) =>
        encodeI18nMessage('feature.dungeonRun.said.initiative', {
          name: nameOf.get(who) ?? '',
          total,
          roll: `${faces.join('/')}${bonus < 0 ? '−' : '+'}${Math.abs(bonus)}`,
        })
      );
    const head = encodeI18nMessage(`feature.dungeonRun.said.${begins ? 'fight' : 'joined'}`);
    this.chat.sendSystemNotice('adventure', encodeI18nList([head, ...lines], '\n'));
  }

  /** Hands the room's round over to the fight: the first round begun, and the first turn given. */
  startRounds(): void {
    this.turns.next();
    if (!this.turns.currentIdentifier) this.turns.next();
  }
}
