import { inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureClockService } from '@axe/application/adventure/adventure-clock.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureRollsService } from '@axe/application/adventure/adventure-rolls.service';
import { dressFighter } from '@axe/application/adventure/battle-dress';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { EffectCastService } from '@axe/application/effect/effect-cast.service';
import { EffectLibraryService } from '@axe/application/effect/effect-library.service';
import { encodeI18nList, encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { DoorService } from '@axe/application/tabletop/door.service';
import { GameObject } from '@axe/core/sync/game-object';
import { restSeen, type RollSeen } from '@axe/domain/adventure/rolls-seen';
import { keepFighters, type RunCast } from '@axe/domain/adventure/run-board';
import { readRunFight } from '@axe/domain/adventure/run-records';
import {
  dayOf,
  HOUR_S,
  LONG_REST_S,
  longRestWait,
  type RestBar,
  restBarOf,
  SHORT_REST_S,
  WANDER_DIE,
  WANDER_HOUR_DIE,
} from '@axe/domain/adventure/run-time';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import { isUp } from '@axe/domain/rules5e/battle';
import { feetBetween, footprintOf, GROUND, groundIs, reachOf, wayTo } from '@axe/domain/rules5e/battle-ground';
import { hitDiceLeft, restLong, restShort } from '@axe/domain/rules5e/resting';
import { rollDie } from '@axe/domain/rules5e/rules-dice';

/** The effect those who come round at a rest are shown in. */
const RESTED_IN = 'EffectPreset_heal_2';

/** How the party stood before a rest, by their marks. */
type Standing = ReadonlyMap<string, { readonly hp: number; readonly dice: number }>;

/**
 * The party of an adventure resting, by the rules it is played by: a short rest is an hour, and a long one
 * eight, which may be had no sooner after the last than those rules allow, the party waiting out the time
 * before it where it must. Nobody rests while a fight is on, or with a foe in sight, and one who lies
 * fallen has nothing of a rest.
 *
 * As a long rest begins, a band that is about may come upon the party: a die is rolled for it, on whose 1
 * the nearest band that is up and has yet to fight comes in some hour of it, into the party's sight, and the
 * rest is cut short. That die is the adventure's own, as the rules have no table for it.
 *
 * Asked of the seat that runs the adventure alone.
 */
@Injectable({ providedIn: 'root' })
export class AdventureRestService {
  private readonly boards = inject(AdventureBoardService);
  private readonly clock = inject(AdventureClockService);
  private readonly fights = inject(AdventureFightService);
  private readonly rolls = inject(AdventureRollsService);
  private readonly doors = inject(DoorService);
  private readonly presets = inject(EffectLibraryService);
  private readonly casts = inject(EffectCastService);
  private readonly chat = inject(ChatMessageService);

  /** Why the party may not rest now, or null where it may. */
  barOf(board: AdventureBoard): RestBar | null {
    return restBarOf({ fighting: readRunFight(board.run.fight) !== null, foesInSight: this.foesInSight(board) });
  }

  /** How long the party has to wait before it may begin a long rest, in seconds; none where it may now. */
  waitOf(board: AdventureBoard): number {
    return longRestWait(this.clock.timeOf(board.run), board.shelf.edition);
  }

  /** How many bands could come upon the party at a long rest now. */
  wandering(board: AdventureBoard): number {
    return this.wanderers(board).length;
  }

  /** Has the party rest, unless it may not now. */
  rest(board: AdventureBoard, kind: 'shortRest' | 'longRest'): void {
    if (this.barOf(board) !== null) return;
    if (kind === 'shortRest') this.restShortly(board);
    else this.restLong(board);
  }

  private restShortly(board: AdventureBoard): void {
    const party = this.partyOf(board);
    const before = standingOf(party);
    const rolled = this.shortRest(board, party);
    this.rolls.sum(board, rolled, false);
    this.clock.pass(board, SHORT_REST_S);
    this.tell(board, [say('shortRest')], party, before, 'shortRest');
  }

  private restLong(board: AdventureBoard): void {
    const party = this.partyOf(board);
    const before = standingOf(party);
    const told: string[] = [];
    const wait = this.waitOf(board);
    if (wait > 0) {
      const hours = Math.ceil(wait / HOUR_S);
      for (let hour = 0; hour < hours; hour++) {
        this.shortRest(board, party);
        this.clock.pass(board, HOUR_S);
      }
      told.push(say('waited', { hours }));
    }
    const [comers] = this.wanderers(board);
    if (comers) {
      const face = rollDie(WANDER_DIE, this.fights.draw);
      this.rolls.sum(board, [this.wanderSeen(party, face)], false);
      if (face === 1) {
        this.comeUpon(board, comers, party, before, told);
        return;
      }
      told.push(say('wanderedNot', { face }));
    }
    const began = this.clock.timeOf(board.run).now;
    const able = party.filter(({ fighter }) => fighter.hp > 0 && !fighter.dead);
    this.clock.pass(board, LONG_REST_S);
    for (const { fighter } of able) restLong(fighter, board.shelf.edition);
    this.write(board, party);
    this.clock.rested(board.run, began);
    const kind = board.shelf.edition === '5.1' ? 'longRestEarlier' : 'longRest';
    this.tell(board, [...told, say(kind)], party, before, 'longRest');
  }

  /**
   * Has a band come upon the party in some hour of its long rest, which ends there: by SRD 5.2.1 one who
   * rested an hour before has what a short rest gives, and by 5.1 nothing. The band comes into the party's
   * sight, and the fight begins.
   */
  private comeUpon(
    board: AdventureBoard,
    comers: readonly RunCast[],
    party: readonly RunCast[],
    before: Standing,
    told: string[]
  ): void {
    const hour = rollDie(WANDER_HOUR_DIE, this.fights.draw);
    const able = party.filter(({ fighter }) => fighter.hp > 0 && !fighter.dead);
    this.clock.pass(board, (hour - 1) * HOUR_S + HOUR_S / 2);
    const isShort = board.shelf.edition === '5.2.1' && hour > 1;
    if (isShort) this.shortRest(board, able);
    told.push(say('comeUpon', { hour, name: bandNameOf(comers) }), say(isShort ? 'restCutShort' : 'restCut'));
    this.tell(board, told, party, before, 'shortRest');
    this.bringInSight(board, comers, party);
    const [{ band }] = comers;
    if (band) this.fights.begin(board.run, [band.id]);
  }

  /** Has a band walk toward the party until it first comes into its sight, the doors in its way opened. */
  private bringInSight(board: AdventureBoard, comers: readonly RunCast[], party: readonly RunCast[]): void {
    const { battle, grid } = board;
    const up = party.filter(({ fighter }) => !fighter.dead);
    if (up.length < 1) return;
    const taken = new Set(
      board.cast
        .filter((one) => !comers.includes(one) && !one.fighter.dead)
        .flatMap(({ fighter }) => footprintOf(grid, fighter))
    );
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        for (const { piece, fighter } of comers) {
          const near = [...up].sort(
            (a, b) => feetBetween(grid, fighter, a.fighter) - feetBetween(grid, fighter, b.fighter)
          )[0];
          const reach = reachOf(battle.ground, { at: fighter.at, span: fighter.span, opens: true }, Infinity);
          const way = wayTo(reach, near.fighter.at);
          const fits = (cell: number): boolean =>
            footprintOf(grid, { at: cell, span: fighter.span }).every((one) => !taken.has(one));
          const seen = way.findIndex(
            (cell, at) => at > 0 && fits(cell) && this.boards.isSeen(board, { ...fighter, at: cell })
          );
          const stop = seen > 0 ? seen : lastWhere(way, fits);
          if (stop < 1) continue;
          for (const cell of way.slice(1, stop + 1)) {
            const door = groundIs(battle.ground, cell, GROUND.door) ? this.boards.doorAt(board, cell) : null;
            if (door) this.doors.setOpenByMechanism(door, true);
          }
          fighter.at = way[stop];
          for (const cell of footprintOf(grid, fighter)) taken.add(cell);
          this.boards.stand(board, piece, way[stop]);
        }
      })
    );
  }

  /** Has some of the party rest an hour, those who lie fallen having nothing of it, and answers the hit dice they rolled. */
  private shortRest(board: AdventureBoard, party: readonly RunCast[]): RollSeen[] {
    const rolled = party.flatMap(({ mark, fighter }) => {
      const thrown = restShort(fighter, this.fights.draw);
      return thrown ? [restSeen(mark, thrown)] : [];
    });
    this.write(board, party);
    return rolled;
  }

  /** The bands that could come upon the party, the nearest first: up, yet to fight, awake, and no boss's. */
  private wanderers(board: AdventureBoard): RunCast[][] {
    const { grid, cast } = board;
    const party = cast.filter(({ band, fighter }) => !band && !fighter.dead);
    const bands = new Map<string, RunCast[]>();
    for (const one of cast) {
      const { band, fighter } = one;
      if (!band || band.roused || band.stung || band.boss || band.mood === 'asleep' || !isUp(fighter)) continue;
      bands.set(band.id, [...(bands.get(band.id) ?? []), one]);
    }
    const far = (members: readonly RunCast[]): number =>
      Math.min(...members.flatMap(({ fighter }) => party.map((hero) => feetBetween(grid, fighter, hero.fighter))));
    return [...bands.values()].sort((a, b) => far(a) - far(b));
  }

  private foesInSight(board: AdventureBoard): boolean {
    return board.cast.some(({ band, fighter }) => band !== null && isUp(fighter) && this.boards.isSeen(board, fighter));
  }

  private partyOf(board: AdventureBoard): RunCast[] {
    return board.cast.filter(({ band }) => !band);
  }

  /** The roll for whether a band comes upon the party, as the first of them who is up rolls it. */
  private wanderSeen(party: readonly RunCast[], face: number): RollSeen {
    const who = party.find(({ fighter }) => isUp(fighter))?.mark ?? party[0]?.mark ?? '';
    return { who, to: 'wander', name: '', dice: [{ sides: WANDER_DIE, face }], plus: 0, total: face };
  }

  private write({ run, words }: AdventureBoard, party: readonly RunCast[]): void {
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        for (const { piece, fighter } of party) dressFighter(piece, fighter, () => true, words);
        keepFighters(
          run,
          party.map(({ fighter }) => fighter)
        );
      })
    );
  }

  /**
   * Tells the room what came of a rest for whom, that those who lay fallen as it began had nothing of it, and
   * what time it is now, and shows those it brought back come round.
   */
  private tell(
    board: AdventureBoard,
    lines: readonly string[],
    party: readonly RunCast[],
    before: Standing,
    kind: 'shortRest' | 'longRest'
  ): void {
    const hpBefore = ({ mark, fighter }: RunCast): number => before.get(mark)?.hp ?? fighter.hp;
    const better = party.filter((one) => hpBefore(one) > 0 && one.fighter.hp > hpBefore(one));
    const fallen = party.filter((one) => hpBefore(one) <= 0 && !one.fighter.dead);
    const preset = this.presets.get(RESTED_IN);
    if (preset && better.length > 0) {
      this.casts.fire(
        preset,
        better.map(({ piece }) => piece),
        null
      );
    }
    const lineOf = ({ mark, piece, fighter }: RunCast): string => {
      const { hp, dice } = before.get(mark)!;
      const left = hitDiceLeft(fighter);
      return say(kind === 'shortRest' && left < dice ? 'restedOnDice' : 'rested', {
        name: saidNameOf(piece),
        before: hp,
        after: fighter.hp,
        spent: dice - left,
        left,
      });
    };
    const { day, time } = dayOf(this.clock.timeOf(board.run).now);
    this.chat.sendSystemNotice(
      'adventure',
      encodeI18nList(
        [
          ...lines,
          ...better.map(lineOf),
          ...fallen.map(({ piece }) => say('restFallen', { name: saidNameOf(piece) })),
          say('timeNow', { day, time }),
        ],
        '\n'
      )
    );
  }
}

/** The place of the last cell of a way that something is true of, or -1 where it is of none. */
function lastWhere(way: readonly number[], isIt: (cell: number) => boolean): number {
  for (let at = way.length - 1; at >= 0; at--) if (isIt(way[at])) return at;
  return -1;
}

function standingOf(party: readonly RunCast[]): Standing {
  return new Map(party.map(({ mark, fighter }) => [mark, { hp: fighter.hp, dice: hitDiceLeft(fighter) }]));
}

/** What a band is called by the first of it, the number that tells it from others of its kind left off. */
function bandNameOf([first]: readonly RunCast[]): string {
  return first ? saidNameOf(first.piece).replace(/\s*\d+$/, '') : '';
}

function say(key: string, params: Record<string, unknown> = {}): string {
  return encodeI18nMessage(`feature.dungeonRun.said.${key}`, params);
}
