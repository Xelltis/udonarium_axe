import { inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureClockService } from '@axe/application/adventure/adventure-clock.service';
import { AdventureDeedsService } from '@axe/application/adventure/adventure-deeds.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureGearService } from '@axe/application/adventure/adventure-gear.service';
import { AdventureIceService } from '@axe/application/adventure/adventure-ice.service';
import { AdventureLampsService } from '@axe/application/adventure/adventure-lamps.service';
import { AdventureRollsService } from '@axe/application/adventure/adventure-rolls.service';
import { AdventureStageService } from '@axe/application/adventure/adventure-stage.service';
import { dressFighter } from '@axe/application/adventure/battle-dress';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { EffectCastService } from '@axe/application/effect/effect-cast.service';
import { EffectLibraryService } from '@axe/application/effect/effect-library.service';
import { encodeI18nList, encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { DoorService } from '@axe/application/tabletop/door.service';
import { GameObject } from '@axe/core/sync/game-object';
import { brokenOff, type BrokenRest, restLeft, strained } from '@axe/domain/adventure/broken-rest';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { isAwake } from '@axe/domain/adventure/lookout';
import type { RestComer, RestDeed, RestedFrom, RestKind } from '@axe/domain/adventure/rest-stages';
import { restSeen, type RollSeen } from '@axe/domain/adventure/rolls-seen';
import { keepCarried, keepFighters, type RunCast } from '@axe/domain/adventure/run-board';
import { readRunCamp } from '@axe/domain/adventure/run-camp';
import { readRunFight } from '@axe/domain/adventure/run-records';
import {
  dayOf,
  HOUR_S,
  type NightAhead,
  nightAhead,
  type RestBar,
  restBarOf,
  WANDER_DIE,
  WANDER_HOUR_DIE,
} from '@axe/domain/adventure/run-time';
import { asleepAt, type Camper, hoursTranced } from '@axe/domain/adventure/watches';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import { restLostBy } from '@axe/domain/rules5e/ailing';
import type { Beat, Fighter } from '@axe/domain/rules5e/battle';
import { isHere, isUp } from '@axe/domain/rules5e/battle';
import { feetBetween, footprintOf, GROUND, groundIs, reachOf, wayTo } from '@axe/domain/rules5e/battle-ground';
import { isOnAnotherPlane } from '@axe/domain/rules5e/casting-aside';
import { traitOf } from '@axe/domain/rules5e/conditions';
import { type Sheltering, shelterOf } from '@axe/domain/rules5e/domes';
import { haveMeal, restFed } from '@axe/domain/rules5e/fare';
import { endHaunting, hauntSleepers } from '@axe/domain/rules5e/haunting';
import { INSPIRATION, isInspired, reward } from '@axe/domain/rules5e/inspiration';
import { lightAgain, putOutAll } from '@axe/domain/rules5e/lamp-stock';
import { isInJar } from '@axe/domain/rules5e/magic-jar';
import { askedAtRest, leaveShapesToRest } from '@axe/domain/rules5e/rest-choices';
import { cureAtRest } from '@axe/domain/rules5e/rest-cures';
import { mendAtRest } from '@axe/domain/rules5e/rest-mending';
import { tollOfRest } from '@axe/domain/rules5e/rest-toll';
import { clearAfterFight, hasRestedLong, hitDiceLeft, restShort } from '@axe/domain/rules5e/resting';
import { rollDie } from '@axe/domain/rules5e/rules-dice';
import { repairAtRest } from '@axe/domain/rules5e/simulacra';
import { reposeOf } from '@axe/domain/rules5e/slumber';
import { singFor } from '@axe/domain/rules5e/song-of-rest';
import { sendOffAtRest } from '@axe/domain/rules5e/summons';

/** The effect those who come round at a rest are shown in. */
const RESTED_IN = 'EffectPreset_heal_2';

/** How long mending one thing that has corroded takes, in seconds. */
const MEND_S = 60;

/** How many hours longer a party that keeps coming to harm in a long rest goes on with it at the most. */
const MOST_HOURS_MORE = 8;

/**
 * The party of an adventure resting, by the rules it is played by: a short rest is an hour, and a long one eight, which
 * may be had no sooner after the last than those rules allow, the party waiting out the time before it where it must.
 * Nobody rests while a fight is on, or with a foe in sight, and one who lies fallen has nothing of a rest.
 *
 * As a long rest begins, a band that is about may come upon the party: a die is rolled for it, on whose 1 the nearest
 * band that is up and has yet to fight comes in some hour of it, into the party's sight, and the rest is cut short.
 * That die is the adventure's own, as the rules have no table for it. A rest cut short may be gone on with (see
 * `BrokenRest`), and whoever stood no watch at that hour is asleep as the fight begins (see `watchesOf`).
 *
 * A party in a dwelling out of the world all through the rest has nobody come upon it, and one in a dome that nobody
 * else comes into has the band wait outside for as long as the dome lasts (see `shelterOf`).
 *
 * One about that troubles the sleep of others does so to one of the party as it rests long (see `hauntSleepers`), who
 * has no good of the rest, but for those sheltered all through it.
 *
 * Before a long rest the party has something to eat and to drink, where that is seen to (see `haveMeal`), and those who
 * can cure what no rest does see to one another with what they have left for the day (see `cureAtRest`), and after it
 * with what it gave them back, or by readying what cures it. What has corroded of what they have is mended in either
 * rest by one who can (see `mendAtRest`), or right after a long one by a wizard readying it.
 *
 * Those of the party who are off on another plane rest there as long, and nothing comes upon a party that is all away.
 *
 * A druid in the shape of a beast takes its own back before it rests, unless its player has it stay (see
 * `leaveShapesToRest`).
 *
 * A rest is a chain of deeds (see `RestDeed` and `AdventureDeedsService`), each of which ends where something is to be
 * written before the next thing somebody may be asked: whoever plays one of the party settles in it on what the books
 * leave to that one, a hit die after another among it.
 *
 * Asked of the seat that runs the adventure alone.
 */
@Injectable({ providedIn: 'root' })
export class AdventureRestService {
  private readonly boards = inject(AdventureBoardService);
  private readonly clock = inject(AdventureClockService);
  private readonly fights = inject(AdventureFightService);
  private readonly lamps = inject(AdventureLampsService);
  private readonly ice = inject(AdventureIceService);
  private readonly gears = inject(AdventureGearService);
  private readonly rolls = inject(AdventureRollsService);
  private readonly stage = inject(AdventureStageService);
  private readonly doors = inject(DoorService);
  private readonly presets = inject(EffectLibraryService);
  private readonly casts = inject(EffectCastService);
  private readonly chat = inject(ChatMessageService);
  private readonly deeds = inject(AdventureDeedsService);

  constructor() {
    this.deeds.handle('rest', (run, deed) => this.goOn(run, deed));
  }

  /** Why the party may not rest now, or null where it may. */
  barOf(board: AdventureBoard): RestBar | null {
    return restBarOf({ fighting: readRunFight(board.run.fight) !== null, foesInSight: this.foesInSight(board) });
  }

  /** The long rest the party would have now: how long before it may begin, and how much there is to it. */
  nightOf(board: AdventureBoard): NightAhead {
    return nightAhead(this.clock.timeOf(board.run), board.shelf.edition);
  }

  /** Who of the party lie down to a long rest, for who stands watch when (see `watchesOf`). */
  campersOf(board: AdventureBoard): Camper[] {
    return this.partyOf(board).flatMap(({ mark, fighter, ally }) =>
      isUp(fighter) && isHere(fighter) ? [{ mark, repose: reposeOf(fighter), serves: !ally }] : []
    );
  }

  /** How many bands could come upon the party at a long rest now. */
  wandering(board: AdventureBoard): number {
    return this.wanderers(board).length;
  }

  /** What would shelter the party all through a long rest it begins now, or null where nothing would. */
  shelterOver(board: AdventureBoard): Sheltering | null {
    const shelter = shelterOf(
      board.battle,
      this.partyOf(board).map(({ fighter }) => fighter)
    );
    const { wait, left } = this.nightOf(board);
    return shelter && shelter.seconds >= wait + left ? shelter : null;
  }

  /** Has the party rest, unless it may not now: what is done in it goes on as whoever is asked in it settles that. */
  rest(board: AdventureBoard, kind: RestKind): void {
    if (this.barOf(board) === null) this.deeds.do(board.run, { is: 'rest', kind, at: 'begins' });
  }

  /** Goes on with a rest from where it has come to; a fight that began since it did breaks it off. */
  private goOn(run: DungeonRun, deed: RestDeed): void {
    const board = this.boards.read(run);
    if (!board) return;
    if (deed.at !== 'begins' && readRunFight(run.fight) !== null) {
      this.deeds.unasked(() => this.cutByFight(board, deed));
      return;
    }
    switch (deed.at) {
      case 'begins':
        return this.beginRest(board, deed);
      case 'hour':
        return this.endHour(board, deed);
      case 'lies':
        return this.lieDown(board, deed);
      case 'comesUpon':
        return this.comeUpon(board, deed);
      case 'wakes':
        return this.wakeUp(board, deed);
    }
  }

  private beginRest(board: AdventureBoard, deed: RestDeed): void {
    if (this.barOf(board) !== null) return;
    const { run, battle } = board;
    const party = this.partyOf(board);
    this.show(
      board,
      leaveShapesToRest(
        battle,
        party.map(({ fighter }) => fighter)
      )
    );
    const before = standingOf(party);
    const { wait, left, going } = this.nightOf(board);
    if (deed.kind === 'shortRest') return this.haveHour(board, { ...deed, at: 'hour', before });
    const waits = Math.ceil(wait / HOUR_S);
    const told = [
      ...(going ? [say('restResumed', { hours: hoursOf(left) })] : []),
      ...(waits > 0 ? [say('waited', { hours: waits })] : []),
    ];
    if (waits > 0) this.haveHour(board, { ...deed, at: 'hour', before, told, waits });
    else this.deeds.do(run, { ...deed, at: 'lies', before, told });
  }

  /** Has an hour of rest go by, and goes on with it after that; whoever is not up as it begins has nothing of it. */
  private haveHour({ run, cast }: AdventureBoard, deed: RestDeed): void {
    const up = this.partyOf({ cast }).filter(({ fighter }) => mayRest(fighter));
    this.clock.goBy(run, HOUR_S, { rests: true });
    this.deeds.do(run, { ...deed, lay: hpOf(up) });
  }

  /** Has the party have what an hour's rest gives, as it is over: all there is to a short one, or one of a wait. */
  private endHour(board: AdventureBoard, deed: RestDeed): void {
    const party = this.partyOf(board);
    const sated = new Set(deed.sated);
    const { rolled, beats } = this.shortRest(board, party.filter(layDown(deed)), sated);
    if (deed.kind === 'longRest') {
      const waits = (deed.waits ?? 1) - 1;
      this.keepRested(board, party, rolled);
      this.show(board, beats);
      if (waits > 0) this.haveHour(board, { ...deed, waits, sated: [...sated] });
      else this.deeds.do(board.run, { ...deed, at: 'lies' });
      return;
    }
    const mended = mendAtRest(board.battle);
    this.keepRested(board, party, rolled);
    this.tell(board, [say('shortRest'), ...restLostTo(board, party, 'shortRest')], party, deed);
    this.show(board, [...beats, ...mended]);
  }

  /**
   * Has the party lie down for the night, those who can cure what no rest does having seen to it, and rolls whether a
   * band comes upon it, and when.
   */
  private lieDown(board: AdventureBoard, deed: RestDeed): void {
    const { run, battle } = board;
    const party = this.partyOf(board);
    const { left } = this.nightOf(board);
    const seenTo = [...cureAtRest(battle, this.fights.draw), ...mendAtRest(battle), ...haveMeal(battle)];
    const all = party.map(({ fighter }) => fighter);
    const lit = readRunCamp(run.camp).dark ? { lit: putOutAll(battle, all) } : {};
    const shelter = shelterOf(battle, all);
    const safe = shelter !== undefined && shelter.seconds >= left;
    const isAway = safe && shelter.as === 'dwelling';
    const [comers] = isAway ? [] : this.wanderers(board);
    const told = [...(deed.told ?? [])];
    const face = comers ? rollDie(WANDER_DIE, this.fights.draw) : undefined;
    let comer: RestComer | undefined;
    if (isAway) told.push(say('dwelt', { what: board.words.spell(shelter.spell) }));
    else if (face !== undefined && face !== 1) told.push(say('wanderedNot', { face }));
    else if (comers?.[0].band) {
      const hour = rollDie(WANDER_HOUR_DIE, this.fights.draw);
      const came = ((hour - 1) * HOUR_S + Math.min(hour * HOUR_S, left)) / 2;
      const { spell, seconds = 0 } = shelter ?? {};
      if ((hour - 1) * HOUR_S >= left) told.push(say('wanderedLate', { name: bandNameOf(comers) }));
      else {
        const isKeptOut = seconds > came;
        comer = {
          band: comers[0].band.id,
          hour,
          slept: isKeptOut ? seconds : came,
          ...(isKeptOut && spell !== undefined ? { spell } : {}),
        };
        if (safe) told.push(this.cameLine(board, comers, comer));
      }
    }
    this.carry(board);
    this.show(board, seenTo);
    this.dress(board, party);
    if (face !== undefined) this.rolls.sum(board, [this.wanderSeen(party, face)], false);
    const lying = party.filter(({ fighter }) => mayRest(fighter));
    const { now: from } = this.clock.timeOf(run);
    const lain = { ...deed, told, from, safe, lay: hpOf(lying), ...(comer ? { comer } : {}), ...lit };
    const isCut = comer !== undefined && !safe;
    this.clock.goBy(run, isCut ? comer!.slept : left, { rests: true });
    this.deeds.do(run, { ...lain, at: isCut ? 'comesUpon' : 'wakes' });
  }

  /**
   * Has the party have what a long rest gives, as it is over. By the newer rules one that came to harm in it has it
   * broken off by that, and goes on with it at once, an hour longer for it (see `BrokenRest`), the others staying with
   * them; whoever comes to harm to the last has a rest that is never over.
   */
  private wakeUp(board: AdventureBoard, deed: RestDeed): void {
    const { run, battle, shelf } = board;
    const { told = [], lay = {}, longer = 0, from = this.clock.timeOf(run).now, comer, safe = false } = deed;
    const party = this.partyOf(board);
    const { going } = this.nightOf(board);
    const lying = party.filter(layDown(deed)).filter(({ mark }) => !going?.done.includes(mark));
    const hurt =
      shelf.edition === '5.1'
        ? []
        : lying.filter(({ mark, fighter }) => fighter.hp < Math.min(lay[mark], fighter.maxHp));
    if (hurt.length > 0 && longer < MOST_HOURS_MORE) {
      this.clock.goBy(run, HOUR_S, { rests: true });
      this.deeds.do(run, { ...deed, longer: longer + 1, lay: hpOf(lying) });
      return;
    }
    const able = lying.filter((one) => !hurt.includes(one));
    const rested = able.map(({ fighter }) => fighter);
    const slept = rested.filter(isUp);
    const about = safe ? [] : this.hauntersOf(board);
    const haunted = hauntSleepers(battle, slept, about, this.fights.draw);
    const lost = restLostTo(board, able, 'longRest');
    const handing = rested.filter((one) => traitOf(one, 'inspired') !== undefined && isInspired(battle, one));
    for (const one of rested) restFed(battle, one);
    const after = [
      ...rested.flatMap((one) => tollOfRest(battle, one, this.fights.draw)),
      ...cureAtRest(battle, this.fights.draw, true),
      ...sendOffAtRest(battle, rested),
    ];
    const mended = [...mendAtRest(battle, true), ...repairAtRest(battle, slept)];
    const woken = endHaunting(battle, slept, about, this.fights.draw);
    const handed = this.handOn(board, party, handing);
    if (deed.lit) lightAgain(battle, slept, deed.lit);
    this.write(board, party);
    this.carry(board);
    this.clock.rested(run, going?.began ?? from);
    const mending = mended.filter(({ is }) => is === 'mend').length * MEND_S;
    const lines = [
      ...told,
      ...(longer > 0 ? [say('restHurt', { hours: longer })] : []),
      ...hurt.map(({ piece }) => say('restUndone', { name: saidNameOf(piece) })),
      say(shelf.edition === '5.1' ? 'longRestEarlier' : 'longRest'),
      ...lost,
      ...handed,
    ];
    this.tell(board, lines, party, deed, mending);
    this.show(board, [...haunted, ...woken, ...after, ...mended]);
    this.clock.goBy(run, mending);
    const comers = comer ? this.bandOf(board, comer) : [];
    if (comers.length > 0) this.bringUpon(board, comers, party);
    else this.deeds.do(run, { is: 'tend' });
  }

  /** Has whoever gains its inspiration anew by a rest, and has it yet, hand that on, and answers what is said of it. */
  private handOn({ battle, words }: AdventureBoard, party: readonly RunCast[], handing: readonly Fighter[]): string[] {
    const own = party.filter(({ ally }) => !ally);
    return handing.flatMap((one) => {
      const others = own.map(({ fighter }) => fighter).filter((other) => other !== one);
      const to = reward(battle, one, others);
      const [from, on] = [one, to].map((each) => own.find(({ fighter }) => fighter === each)?.piece);
      if (!from || !on || to === one) return [];
      const what = words.doing(INSPIRATION[battle.edition]);
      return [say('handsOn', { name: saidNameOf(from), to: saidNameOf(on), what })];
    });
  }

  /** Shows what came of a rest besides what it gives, where anything did. */
  show(board: AdventureBoard, beats: readonly Beat[]): void {
    if (beats.length > 0) this.stage.showAtOnce(board, beats);
  }

  /** Those of a band that comes upon the party who can come yet. */
  private bandOf({ cast }: AdventureBoard, { band: id }: RestComer): RunCast[] {
    return cast.filter(({ band, fighter }) => band?.id === id && isUp(fighter) && isHere(fighter));
  }

  /** What is said of a band that has come upon the party, or been kept out by what shelters that. */
  private cameLine({ words }: AdventureBoard, comers: readonly RunCast[], { hour, spell }: RestComer): string {
    const name = bandNameOf(comers);
    return spell === undefined
      ? say('comeUpon', { hour, name })
      : say('keptOut', { hour, name, what: words.spell(spell) });
  }

  /**
   * Has a band come upon the party in some hour of its long rest, or of one that goes on, which is broken off there and
   * may be gone on with after (see `BrokenRest`): by SRD 5.2.1 one who rested an hour before has what a short rest
   * gives, and by 5.1 nothing; but one to whom the hours till then are the whole of a long rest has had that. One that
   * comes to a dome it cannot go into waits for that to be over, which is when the rest breaks off, and by then whoever
   * stands watch has woken the rest. The band comes into the sight of those awake, and the fight begins with the others
   * asleep. Where nothing is left of the band by then the rest goes on.
   */
  private comeUpon(board: AdventureBoard, deed: RestDeed): void {
    const { run, battle, shelf } = board;
    const { comer, told = [], from = 0 } = deed;
    if (!comer) return;
    const party = this.partyOf(board);
    const comers = this.bandOf(board, comer);
    const { slept } = comer;
    const { left, going } = this.nightOf(board);
    if (comers.length < 1) {
      this.clock.goBy(run, left - slept, { rests: true });
      this.deeds.do(run, { ...deed, at: 'wakes', comer: undefined });
      return;
    }
    const able = party.filter(layDown(deed)).filter(({ fighter }) => isUp(fighter) || isInJar(fighter));
    const { watches } = readRunCamp(run.camp);
    const isShort = shelf.edition === '5.2.1' && slept >= HOUR_S;
    const rested = (going?.rested ?? 0) + slept;
    const done = able.filter(
      ({ mark, fighter }) => !going?.done.includes(mark) && hasRestedLong(fighter, hoursTranced(mark, rested, watches))
    );
    const whole = done.map(({ fighter }) => fighter);
    for (const one of whole) restFed(battle, one);
    const after = [
      ...whole.flatMap((one) => tollOfRest(battle, one, this.fights.draw)),
      ...sendOffAtRest(battle, whole),
    ];
    const short = isShort ? able.filter((one) => !done.includes(one)) : [];
    const { rolled, beats } = this.shortRest(board, short);
    this.keepRested(board, short, rolled);
    this.write(board, done);
    const broken = brokenOff(going, { began: from, slept, done: done.map(({ mark }) => mark) });
    this.clock.brokeOff(run, broken);
    const campers = this.campersOf(board);
    const abed = asleepAt(campers, rested, watches);
    const asleep = comer.spell !== undefined && abed.length < campers.length ? [] : abed;
    const lines = [
      ...told,
      this.cameLine(board, comers, comer),
      say(isShort ? 'restCutShort' : 'restCut'),
      ...done.map(({ piece }) => say('restedBefore', { name: saidNameOf(piece) })),
      this.goesOnLine(board, broken),
      ...this.saidOfWatch(board, campers, asleep),
    ];
    this.tell(board, lines, party, { ...deed, kind: 'shortRest' });
    this.show(board, [...after, ...beats]);
    this.bringUpon(board, comers, party, asleep);
  }

  /**
   * Breaks a rest off for a fight that began in it otherwise than by a band coming upon the party: a short one gives
   * nothing then, and a long one may be gone on with after, but by the newer rules has given what a short one does where
   * an hour of it was over.
   */
  private cutByFight(board: AdventureBoard, deed: RestDeed): void {
    const { run, shelf } = board;
    const { kind, from } = deed;
    if (kind === 'shortRest' || from === undefined) {
      this.chat.sendSystemNotice('adventure', say('restCutByFight'));
      return;
    }
    const slept = this.clock.timeOf(run).now - from;
    const isShort = shelf.edition === '5.2.1' && slept >= HOUR_S;
    if (isShort) {
      const party = this.partyOf(board).filter(layDown(deed));
      this.shortRest(board, party);
      this.dress(board, party);
    }
    const broken = brokenOff(this.nightOf(board).going, { began: from, slept, done: [] });
    this.clock.brokeOff(run, broken);
    const lines = [say(isShort ? 'restCutShort' : 'restCut'), this.goesOnLine(board, broken)];
    this.chat.sendSystemNotice('adventure', encodeI18nList(lines, '\n'));
  }

  /** What is said of how much there is left of a long rest that was broken off by a fight. */
  private goesOnLine({ shelf: { edition } }: AdventureBoard, broken: BrokenRest): string {
    const hours = hoursOf(restLeft(strained(broken, 0, true), edition));
    return say(edition === '5.1' ? 'restGoesOnEarlier' : 'restGoesOn', { hours });
  }

  /** What is said of who was awake and who slept as a band came upon the party, where any of it slept. */
  private saidOfWatch(board: AdventureBoard, campers: readonly Camper[], asleep: readonly string[]): string[] {
    if (asleep.length < 1) return [];
    const comma = encodeI18nMessage('feature.dungeonRun.rules.comma');
    const names = (marks: readonly string[]): string =>
      encodeI18nList(
        marks.map((mark) => this.boards.saidName(board, mark)),
        comma
      );
    const awake = campers.flatMap(({ mark }) => (asleep.includes(mark) ? [] : [mark]));
    return awake.length > 0
      ? [say('watchKept', { awake: names(awake), asleep: names(asleep) })]
      : [say('noWatchKept', { asleep: names(asleep) })];
  }

  /** Has a band come into the sight of the party, and the fight with it begin, some of the party asleep. */
  private bringUpon(
    board: AdventureBoard,
    comers: readonly RunCast[],
    party: readonly RunCast[],
    asleep: readonly string[] = []
  ): void {
    this.bringInSight(board, comers, party, asleep);
    const [{ band }] = comers;
    if (band) this.fights.begin(board.run, [band.id], { asleep });
  }

  /**
   * Has a band walk toward the party until it first comes into the sight of any of it who is awake, or right up to it
   * where nobody is, the doors in its way opened.
   */
  private bringInSight(
    board: AdventureBoard,
    comers: readonly RunCast[],
    party: readonly RunCast[],
    asleep: readonly string[]
  ): void {
    const { battle, grid } = board;
    const awake = { ...board, cast: board.cast.filter(({ mark }) => !asleep.includes(mark)) };
    const up = party.filter(({ fighter }) => isHere(fighter));
    if (up.length < 1) return;
    const taken = new Set(
      board.cast
        .filter((one) => !comers.includes(one) && isHere(one.fighter))
        .flatMap(({ fighter }) => footprintOf(grid, fighter))
    );
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        for (const { piece, fighter } of comers) {
          const near = [...up].sort(
            (a, b) => feetBetween(grid, fighter, a.fighter) - feetBetween(grid, fighter, b.fighter)
          )[0];
          const mover = { at: fighter.at, span: fighter.span, opens: true, strange: true };
          const reach = reachOf(battle.ground, mover, Infinity);
          const way = wayTo(reach, near.fighter.at);
          const fits = (cell: number): boolean =>
            footprintOf(grid, { at: cell, span: fighter.span }).every((one) => !taken.has(one));
          const seen = way.findIndex(
            (cell, at) => at > 0 && fits(cell) && this.boards.isSeen(awake, { ...fighter, at: cell })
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

  /**
   * Has some of the party rest an hour, whoever plays them asked what is theirs to settle, those who lie fallen having
   * nothing of it. Answers the hit dice they rolled, and what else came of it; writes nothing (see
   * {@link keepRested}).
   */
  private shortRest(
    { battle }: AdventureBoard,
    party: readonly RunCast[],
    sated?: Set<string>
  ): { readonly rolled: RollSeen[]; readonly beats: Beat[] } {
    const { draw } = this.fights;
    const beats: Beat[] = [];
    const singers = party.map(({ fighter }) => fighter);
    const choices = askedAtRest(battle, draw, (beat) => beats.push(beat), sated);
    const rolled = party.flatMap(({ mark, fighter }) => {
      const thrown = restShort(fighter, draw, choices);
      if (thrown.length < 1) return [];
      const sung = singFor(battle, singers, fighter, draw);
      return [restSeen(mark, ...thrown, ...(sung ? [sung] : []))];
    });
    return { rolled, beats };
  }

  /**
   * Writes down some of the party as they stand after an hour's rest, with the hit dice they rolled, and has each give
   * it to what they meant to of what is magic (see `AdventureGearService.rested`).
   */
  private keepRested(board: AdventureBoard, party: readonly RunCast[], rolled: readonly RollSeen[]): void {
    this.write(board, party);
    this.gears.rested(
      board,
      party.filter(({ fighter }) => !fighter.dead && fighter.hp > 0 && !restLostBy(fighter, 'shortRest'))
    );
    if (rolled.length > 0) this.rolls.sum(board, rolled, false);
  }

  /** The bands that could come upon the party, the nearest first: up, yet to fight, awake, and no boss's. */
  private wanderers(board: AdventureBoard): RunCast[][] {
    const { grid, cast } = board;
    const party = cast.filter(({ band, fighter }) => !band && isHere(fighter));
    if (party.length < 1) return [];
    const bands = new Map<string, RunCast[]>();
    for (const one of cast) {
      const { band, fighter } = one;
      if (!band || band.roused || band.stung || band.boss || !isAwake({ fighter, mood: band.mood }) || !isUp(fighter))
        continue;
      bands.set(band.id, [...(bands.get(band.id) ?? []), one]);
    }
    const far = (members: readonly RunCast[]): number =>
      Math.min(...members.flatMap(({ fighter }) => party.map((hero) => feetBetween(grid, fighter, hero.fighter))));
    return [...bands.values()].sort((a, b) => far(a) - far(b));
  }

  /** Those about that are up and awake, who may trouble the sleep of the party where they do so to others. */
  private hauntersOf({ cast }: AdventureBoard): Fighter[] {
    return cast.flatMap(({ band, fighter }) =>
      band && isAwake({ fighter, mood: band.mood }) && isUp(fighter) ? [fighter] : []
    );
  }

  private foesInSight(board: AdventureBoard): boolean {
    return board.cast.some(({ band, fighter }) => band !== null && isUp(fighter) && this.boards.isSeen(board, fighter));
  }

  private partyOf({ cast }: Pick<AdventureBoard, 'cast'>): RunCast[] {
    return cast.filter(({ band }) => !band);
  }

  /** The roll for whether a band comes upon the party, as the first of them who is up rolls it. */
  private wanderSeen(party: readonly RunCast[], face: number): RollSeen {
    const who = party.find(({ fighter }) => isUp(fighter))?.mark ?? party[0]?.mark ?? '';
    return { who, to: 'wander', name: '', dice: [{ sides: WANDER_DIE, face }], plus: 0, total: face };
  }

  /** Writes down how the party stands after a rest, none of them hidden, or in the middle of anything, any more. */
  private write(board: AdventureBoard, party: readonly RunCast[]): void {
    clearAfterFight(
      party.map(({ fighter }) => fighter),
      board.battle.standing
    );
    this.dress(board, party);
  }

  /** Writes down what is left of what the party carries, and where its lights burn. */
  private carry(board: AdventureBoard): void {
    GameObject.unwatched(() => {
      this.lamps.settle(board);
      this.ice.settle(board);
      keepCarried(board.run, board.battle);
    });
  }

  private dress({ run, words }: AdventureBoard, party: readonly RunCast[]): void {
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
   * what time it is so many seconds from now, and shows those it brought back come round.
   */
  private tell(
    board: AdventureBoard,
    lines: readonly string[],
    party: readonly RunCast[],
    { kind, before = {} }: Pick<RestDeed, 'kind' | 'before'>,
    later = 0
  ): void {
    const hpBefore = ({ mark, fighter }: RunCast): number => before[mark]?.hp ?? fighter.hp;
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
      const { hp, dice } = before[mark];
      const left = hitDiceLeft(fighter);
      return say(kind === 'shortRest' && left < dice ? 'restedOnDice' : 'rested', {
        name: saidNameOf(piece),
        before: hp,
        after: fighter.hp,
        spent: dice - left,
        left,
      });
    };
    const { day, time } = dayOf(this.clock.timeOf(board.run).now + later);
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

function standingOf(party: readonly RunCast[]): Record<string, RestedFrom> {
  return Object.fromEntries(
    party.map(({ mark, fighter }) => [mark, { hp: fighter.hp, dice: hitDiceLeft(fighter) }] as const)
  );
}

/** Whether somebody may begin a rest: up, or well where it is out of the world, or in a container. */
function mayRest(fighter: Fighter): boolean {
  return isUp(fighter) || isOnAnotherPlane(fighter) || isInJar(fighter);
}

/** Those who were there as a rest, or the last hour of it, began. */
function layDown({ lay = {} }: RestDeed): (one: RunCast) => boolean {
  return ({ mark }) => lay[mark] !== undefined;
}

function hpOf(party: readonly RunCast[]): Record<string, number> {
  return Object.fromEntries(party.map(({ mark, fighter }) => [mark, fighter.hp] as const));
}

/** What is said of each of a party whom something keeps from having any good of a rest. */
function restLostTo({ words }: AdventureBoard, party: readonly RunCast[], kind: 'shortRest' | 'longRest'): string[] {
  return party.flatMap(({ piece, fighter }) => {
    const by = fighter.hp > 0 && !fighter.dead ? restLostBy(fighter, kind) : undefined;
    return by === undefined ? [] : [say('restLost', { name: saidNameOf(piece), what: words.doing(by) })];
  });
}

/** What a band is called by the first of it, the number that tells it from others of its kind left off. */
function bandNameOf([first]: readonly RunCast[]): string {
  return first ? saidNameOf(first.piece).replace(/\s*\d+$/, '') : '';
}

/** So many seconds as the hours they are of, one begun counted whole. */
function hoursOf(seconds: number): number {
  return Math.ceil(seconds / HOUR_S);
}

function say(key: string, params: Record<string, unknown> = {}): string {
  return encodeI18nMessage(`feature.dungeonRun.said.${key}`, params);
}
