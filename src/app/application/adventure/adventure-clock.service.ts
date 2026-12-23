import { inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureDeedsService } from '@axe/application/adventure/adventure-deeds.service';
import { AdventureGearService } from '@axe/application/adventure/adventure-gear.service';
import { AdventureIceService } from '@axe/application/adventure/adventure-ice.service';
import { AdventureLampsService } from '@axe/application/adventure/adventure-lamps.service';
import { AdventureStageService } from '@axe/application/adventure/adventure-stage.service';
import { AdventureTallyService } from '@axe/application/adventure/adventure-tally.service';
import { AdventureWallsService } from '@axe/application/adventure/adventure-walls.service';
import { dressFighter } from '@axe/application/adventure/battle-dress';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nList, encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { GameObject } from '@axe/core/sync/game-object';
import type { BrokenRest } from '@axe/domain/adventure/broken-rest';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { bearMarch, marchOn, weightOfHours } from '@axe/domain/adventure/forced-march';
import { partyLoad } from '@axe/domain/adventure/party-load';
import {
  climeAbroad,
  keepCamp,
  keepCarried,
  keepFighters,
  keepStanding,
  type RunCast,
} from '@axe/domain/adventure/run-board';
import { readRunCamp } from '@axe/domain/adventure/run-camp';
import { readRoomBefore, readRunFight } from '@axe/domain/adventure/run-records';
import { keepWakings } from '@axe/domain/adventure/run-remains';
import {
  DAY_S,
  dayOf,
  HOUR_S,
  readRunTime,
  ROUND_S,
  type RunTime,
  timeOn,
  type TimeSpent,
  WAKE_DIE,
  writeRunTime,
} from '@axe/domain/adventure/run-time';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import { Config } from '@axe/domain/peer/config';
import { seeToDying } from '@axe/domain/rules5e/aftermath';
import {
  type Beat,
  type Fighter,
  hasBodyToGoTo,
  hasBoon,
  isHere,
  isUp,
  roundsTillItsOwn,
} from '@axe/domain/rules5e/battle';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { isLaden } from '@axe/domain/rules5e/burdens';
import { mayComeBack } from '@axe/domain/rules5e/casting-aside';
import { GONE } from '@axe/domain/rules5e/conditions';
import { dineMeanwhile } from '@axe/domain/rules5e/fare';
import { dawnsIn, type TimeSpan } from '@axe/domain/rules5e/item-charges';
import { type Strolled, strollInto } from '@axe/domain/rules5e/lasting-areas';
import { isSoulInJar } from '@axe/domain/rules5e/magic-jar';
import { noteMet } from '@axe/domain/rules5e/met';
import { type Draw, rollDie } from '@axe/domain/rules5e/rules-dice';
import { ailMeanwhile } from '@axe/domain/rules5e/sicknesses';
import { feetOver, paceOf, walkSeconds } from '@axe/domain/rules5e/travel-pace';

/** Where the party stood when the board was last looked over, and on which floor. */
interface Footing {
  readonly floor: string;
  readonly at: ReadonlyMap<string, number>;
}

/**
 * The time in the story of the adventure the room is on: it goes on as the party walks, fights, sees to
 * things and rests, those of the party who lie fallen come round with it, and the room's clock shows it
 * while the adventure has the clock. Whatever comes of that somebody may be asked about is a deed of its own (see
 * `AdventureDeedsService`).
 *
 * Asked of the seat that runs the adventure alone, which writes the time with the rest of it.
 */
@Injectable({ providedIn: 'root' })
export class AdventureClockService {
  private readonly boards = inject(AdventureBoardService);
  private readonly deeds = inject(AdventureDeedsService);
  private readonly stage = inject(AdventureStageService);
  private readonly tallies = inject(AdventureTallyService);
  private readonly chat = inject(ChatMessageService);
  private readonly walls = inject(AdventureWallsService);
  private readonly gears = inject(AdventureGearService);
  private readonly lamps = inject(AdventureLampsService);
  private readonly ice = inject(AdventureIceService);

  private hand: Draw = Math.random;
  private footing: Footing | null = null;

  constructor() {
    this.deeds.handle('walk', (run, { from }) => this.settleWalk(run, from));
    this.deeds.handle('fallen', (run, { known }) => this.settleFallen(run, known));
    this.deeds.handle('pass', (run, { seconds, rests, fought, away }) => {
      const board = this.boards.read(run);
      if (board && away === 'abroad') board.battle.clime = climeAbroad(run);
      const isInFight = readRunFight(run.fight) !== null;
      this.comeAt(run, board ? this.pass(board, seconds, { rests, away, fought: fought || isInFight }) : []);
    });
  }

  /** Where the dice come from, for a test to load them. */
  get draw(): Draw {
    return this.deeds.drawing(this.hand);
  }

  set draw(draw: Draw) {
    this.hand = draw;
  }

  /** The time of an adventure as it stands. */
  timeOf(run: DungeonRun): RunTime {
    return readRunTime(run.storyTime);
  }

  /**
   * Has so many seconds go by as {@link pass} does once what is being done is over. A fight that is on counts its own
   * rounds, so that nothing wears off with them.
   */
  goBy(run: DungeonRun, seconds: number, spent: TimeSpent = {}): void {
    if (seconds > 0) this.deeds.do(run, { is: 'pass', seconds, ...spent });
  }

  /**
   * Has so many seconds go by, of rest or of anything else (see `TimeSpent`). Those of the party who lie fallen come
   * round on time, with a hit point, and the room is told so; and what the party has that is magic fills again (see
   * `AdventureGearService.passed`). What lies on everybody wears off with it, but for the time of a fight, which has
   * counted that itself. Each whole day of it may be told to end in something, a night among others, whatever comes of
   * that told with the rest. Answers the bands that came to harm by what spells have left.
   */
  pass(board: AdventureBoard, seconds: number, spent: TimeSpent = {}, eachDay?: () => Beat[]): string[] {
    const { now } = this.timeOf(board.run);
    const { time, woken } = timeOn(this.withWakes(board, this.timeOf(board.run)), seconds, spent);
    const span = { from: now, to: time.now };
    const filled = this.gears.passed(board, span, this.draw);
    const up = board.cast.filter(({ mark, fighter }) => woken.includes(mark) && !fighter.dead);
    for (const { fighter } of up) fighter.hp = Math.max(1, fighter.hp);
    const escaped = new Set(board.cast.flatMap(({ mark, fighter }) => (fighter.escaped ? [mark] : [])));
    const worn = eachDay ? this.wearByDay(board, span, spent, eachDay) : this.wear(board, span, spent);

    this.write(board.run, time);
    filled.keep();
    if (filled.beats.length > 0) this.stage.showAtOnce(board, filled.beats);
    this.wake(board, up);
    const hurt = worn ? this.came(board, worn, escaped) : [];
    this.gears.settle(board);
    return hurt;
  }

  /** Has bands that came to harm with no fight on be seen to for it. */
  private comeAt(run: DungeonRun, bands: readonly string[]): void {
    if (bands.length > 0) this.deeds.do(run, { is: 'harmed', bands });
  }

  /**
   * Has what lies on everybody with no fight on wear off where its time is up, and what wastes them away day by day do
   * so (see `wearBetweenFights`): a fight counts their rounds itself. Their sicknesses go by the dawns there are in it
   * either way, and by whether it is a rest (see `ailMeanwhile`), and what they eat and drink by the midnights (see
   * `dineMeanwhile`). Answers what came of it, and null where there was nothing to it.
   */
  private wear(
    { battle }: AdventureBoard,
    span: TimeSpan,
    { rests = false, fought = false, away }: TimeSpent
  ): Beat[] | null {
    const rounds = (span.to - span.from) / ROUND_S;
    const worn = fought ? [] : wearBetweenFights(battle, rounds, this.draw, rests, away);
    const sick = ailMeanwhile(battle, { rounds, dawns: dawnsIn(span), isResting: rests }, this.draw);
    const dined = away === 'lodged' ? [] : dineMeanwhile(battle, span, this.draw);
    return fought && sick.length < 1 && dined.length < 1 ? null : [...worn, ...sick, ...dined];
  }

  /** Has what lies on everybody wear off as in {@link wear}, a day after another, each ending in something. */
  private wearByDay(board: AdventureBoard, { from, to }: TimeSpan, spent: TimeSpent, ends: () => Beat[]): Beat[] {
    const beats: Beat[] = [];
    for (let at = from; at < to; at += DAY_S) {
      beats.push(...(this.wear(board, { from: at, to: Math.min(to, at + DAY_S) }, spent) ?? []));
      if (at + DAY_S <= to) beats.push(...ends());
    }
    return beats;
  }

  /**
   * Writes down how everybody stands and what spells have left with no fight on, shows what came of it, and answers the
   * bands it hurt. With the last of the party dead of it the adventure is lost, whatever goes with them called up by a
   * spell. The room is not told how those get on,
   * by their marks, who `escaped` and are out of its sight, but for their end.
   */
  private came(board: AdventureBoard, beats: readonly Beat[], escaped: ReadonlySet<string> = new Set()): string[] {
    const { run, battle, cast } = board;
    const there = cast.map(({ fighter }) => fighter);
    const fighters = [...there, ...battle.fighters.filter((one) => !there.includes(one))];
    const party = cast.filter(({ band, ally }) => !band && !ally).map(({ fighter }) => fighter);
    const isHurt = (mark: string): boolean => beats.some((beat) => beat.is === 'hurt' && beat.who === mark);
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        keepFighters(run, fighters);
        this.lamps.settle(board);
        this.ice.settle(board);
        keepCarried(run, battle);
        keepWakings(run, battle.remains);
        this.walls.settle(board);
        keepStanding(run, battle.standing);
      })
    );
    const hushed = beats.filter((beat) => 'who' in beat && escaped.has(beat.who) && !this.isTold(board, beat));
    const told = beats.filter((beat) => !hushed.includes(beat));
    if (hushed.length > 0) this.stage.showAtOnce(board, hushed, { isTold: false });
    if (told.length > 0) this.stage.showAtOnce(board, told);
    if (party.length > 0 && party.every(({ dead }) => dead)) this.tallies.close(run, 'lost');
    return [...new Set(cast.flatMap(({ band, mark }) => (band && isHurt(mark) ? [band.id] : [])))];
  }

  /** Whether the room is told a thing of one that got away: as it is where that one is seen, or as it is destroyed. */
  private isTold(board: AdventureBoard, beat: Beat & { readonly who: string }): boolean {
    const isEnd = beat.is === 'dead' || (beat.is === 'escapes' && beat.as === 'late');
    return isEnd || this.boards.isKnown(board, beat.who);
  }

  /**
   * Has each of the party who lies fallen, and steady, roll for the hours after which they come round, and the room told
   * of it, but for those `known` to already. One who has been brought up in the meantime has no time to come round by.
   * Those who lie dying yet are seen to first, once: they go on with their death saves, and the rest see to them, in as
   * many rounds as that takes (see `seeToDying`).
   */
  private settleFallen(run: DungeonRun, known?: Readonly<Record<string, number>>): void {
    const board = readRunFight(run.fight) ? null : this.boards.read(run);
    if (!board) return;
    const before = this.timeOf(run);
    const { beats, rounds } = known ? { beats: [], rounds: 0 } : seeToDying(board.battle, this.draw);
    if (beats.length > 0) {
      keepCarried(run, board.battle);
      this.came(board, beats);
      this.goBy(run, rounds * ROUND_S, { fought: true });
      this.deeds.do(run, { is: 'fallen', known: before.wakes });
      return;
    }
    const time = this.withWakes(board, before);
    if (time !== before) this.write(run, time);
    const told = board.cast.flatMap(({ mark, piece, band }) => {
      const at = time.wakes[mark];
      if (band || at === undefined || (known ?? before.wakes)[mark] === at) return [];
      return [say('fallen', { name: saidNameOf(piece), hours: Math.round((at - time.now) / HOUR_S) })];
    });
    if (told.length > 0) this.chat.sendSystemNotice('adventure', encodeI18nList(told, '\n'));
  }

  /**
   * Has the time go by that a party none of whom can do anything, lying fallen, asleep or paralysed after a fight, takes
   * till the first of them can again, and answers what is to be said of it; nothing where one of them can now, and null
   * where none ever will, as with all of them dead or turned to stone.
   */
  awaitAble(board: AdventureBoard): string[] | null {
    const { now, wakes } = this.timeOf(board.run);
    const waits = board.cast.flatMap(({ band, ally, mark, fighter }) => {
      if (band || ally) return [];
      if (!isHere(fighter)) return this.awayFor(board, fighter);
      const lies = fighter.hp > 0 ? 0 : comesRound(fighter) ? (wakes[mark] ?? now) - now : Infinity;
      return [Math.max(roundsTillItsOwn(fighter) * ROUND_S, lies)];
    });
    const wait = Math.min(...waits, Infinity);
    if (wait <= 0) return [];
    if (wait === Infinity) return null;
    this.pass(board, wait);
    return [
      wait >= HOUR_S
        ? say('hoursUnable', { hours: Math.ceil(wait / HOUR_S) })
        : say('minutesUnable', { minutes: Math.ceil(wait / 60) }),
    ];
  }

  /**
   * The seconds till one out of the world is back: as long as it takes them to walk where they are miles off, none
   * where they have a spell to come back by, or a soul in a container has a body to go to, as long as it takes its own
   * to come round where that lies fallen, and none told of where nothing brings them back.
   */
  private awayFor({ battle, run }: AdventureBoard, fighter: Fighter): number[] {
    if (fighter.dead) return [];
    if (isSoulInJar(fighter)) {
      const everybody = { fighters: [...battle.fighters, ...(battle.about ?? [])] };
      if (hasBodyToGoTo(everybody, fighter)) return [0];
      const left = everybody.fighters.find(({ leftBy }) => leftBy === fighter.id);
      const { now, wakes } = this.timeOf(run);
      return left && !left.dead && comesRound(left) ? [Math.max(0, (wakes[left.id] ?? now) - now)] : [];
    }
    const walks = fighter.effects.find(({ name, turns, until }) => name === GONE && turns !== undefined && until);
    if (walks?.turns !== undefined) return [walks.turns * ROUND_S];
    return mayComeBack(battle, fighter) ? [0] : [];
  }

  /**
   * Whether any of the party is out of the world and will be back by themselves (see {@link awaitAble}), with nobody of
   * it left where they were.
   */
  isAwayAwhile(board: AdventureBoard): boolean {
    return board.cast.some(({ band, ally, fighter }) => !band && !ally && this.awayFor(board, fighter).length > 0);
  }

  /**
   * Has the time the party took to walk where it stands now go by: as long as the one who went furthest
   * since the board was looked over last took, at their pace, and what spells have left on the floor do what it does to
   * those who came into it. Nothing goes by while a fight is on, whose rounds are counted instead, nor as the party
   * comes to another floor. A foe that has gone about since comes into what spells have left as well, in no time of the
   * party's. Whoever they see up close on the way is known to them from then on.
   */
  walked(board: AdventureBoard): void {
    const { run, cast } = board;
    const floor = `${run.identifier} ${run.floor} ${run.tableIdentifier}`;
    const about = cast.filter(({ fighter }) => isUp(fighter));
    const last = this.footing?.floor === floor ? this.footing.at : null;
    this.footing = { floor, at: new Map(about.map(({ mark, fighter }) => [mark, fighter.at])) };
    if (readRunFight(run.fight)) return;
    if (noteMet(board.battle)) this.keep(board);
    if (!last) return;
    const from = about.flatMap(({ mark, fighter }) => {
      const was = last.get(mark);
      return was === undefined || was === fighter.at ? [] : [[mark, was] as const];
    });
    if (from.length > 0) this.deeds.do(run, { is: 'walk', from: Object.fromEntries(from) });
  }

  /** Has what comes of a walk of those on the floor from some cells to where they stand now come to pass. */
  private settleWalk(run: DungeonRun, from: Readonly<Record<string, number>>): void {
    const board = readRunFight(run.fight) ? null : this.boards.read(run);
    if (!board) return;
    const walkers = board.cast.filter(
      ({ mark, fighter }) => isUp(fighter) && (from[mark] ?? fighter.at) !== fighter.at
    );
    const { battle } = board;
    const isSlowed = isLaden(partyLoad(run, board.cast, battle));
    const secondsOf = ({ mark, fighter }: RunCast): number =>
      walkSeconds(
        feetOver(battle.ground, { at: from[mark], span: fighter.span }, fighter),
        paceOf(battle, fighter) ?? 'plain',
        isSlowed
      );
    const party = walkers.filter(({ band }) => !band);
    const seconds = Math.max(0, ...party.map(secondsOf));
    const strolled = walkers.map(({ mark, fighter }): Strolled => ({ fighter, from: from[mark] }));
    const beats = strollInto(battle, strolled, this.draw);
    beats.push(...this.march(board, party, seconds));
    this.comeAt(run, beats.length > 0 ? this.came(board, beats) : []);
    this.goBy(run, seconds);
  }

  /** Has those of the party who walked so many seconds tire of it, where they have been at it for too long that day. */
  march({ run, battle }: AdventureBoard, walkers: readonly RunCast[], seconds: number): Beat[] {
    if (seconds <= 0) return [];
    const camp = readRunCamp(run.camp);
    const counted = seconds * weightOfHours(battle);
    const { march, past } = marchOn(camp.march, this.timeOf(run).now, counted);
    const feet = walkers.flatMap(({ fighter }) => (fighter.called ? [] : [fighter]));
    const beats = bearMarch(battle, feet, past, this.draw);
    keepCamp(run, { ...camp, march });
    return beats;
  }

  /** Writes down how everybody stands. */
  private keep({ run, cast }: AdventureBoard): void {
    const fighters = cast.map(({ fighter }) => fighter);
    GameObject.unwatched(() => keepFighters(run, fighters));
  }

  /** Writes when a long rest was had, from its beginning to its end; with that a new day of walking begins. */
  rested(run: DungeonRun, began: number): void {
    const { march, ...camp } = readRunCamp(run.camp);
    if (march) keepCamp(run, camp);
    const { broken: _broken, ...time } = this.timeOf(run);
    this.write(run, { ...time, longBegan: began, longEnded: time.now });
  }

  /** Writes how far a long rest had come that was broken off. */
  brokeOff(run: DungeonRun, broken: BrokenRest): void {
    this.write(run, { ...this.timeOf(run), broken });
  }

  /** Has the room's clock show the time of an adventure, where the adventure took the clock over. */
  show(run: DungeonRun): void {
    if (!readRoomBefore(run.before)?.gameClock) return;
    const { day, minutes } = dayOf(this.timeOf(run).now);
    const clock = Config.instance.gameClock;
    if (clock.mode === 'hours' && clock.day === day && clock.minutes === minutes) return;
    Config.instance.gameClock = { ...clock, mode: 'hours', day, minutes };
  }

  /**
   * The time with a time to come round by for each who lies fallen and steady and has none, foes knocked out by the older
   * rules among them, and none for the rest.
   */
  private withWakes(board: AdventureBoard, time: RunTime): RunTime {
    const fallen = ({ fighter }: RunCast): boolean =>
      !fighter.dead && fighter.hp <= 0 && fighter.steady === true && comesRound(fighter);
    const wakes: Record<string, number> = {};
    for (const one of board.cast) {
      if (!fallen(one)) continue;
      wakes[one.mark] = time.wakes[one.mark] ?? time.now + rollDie(WAKE_DIE, this.draw) * HOUR_S;
    }
    const same =
      Object.keys(wakes).length === Object.keys(time.wakes).length &&
      Object.entries(wakes).every(([mark, at]) => time.wakes[mark] === at);
    return same ? time : { ...time, wakes };
  }

  private write(run: DungeonRun, time: RunTime): void {
    const text = writeRunTime(time);
    if (run.storyTime !== text) run.storyTime = text;
    this.show(run);
  }

  /** Writes down those who have come round, and tells the room of those of the party, or that it sees. */
  private wake(board: AdventureBoard, woken: readonly RunCast[]): void {
    if (woken.length < 1) return;
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        for (const { piece, fighter } of woken) dressFighter(piece, fighter, () => true, board.words);
        keepFighters(
          board.run,
          woken.map(({ fighter }) => fighter)
        );
      })
    );
    const told = woken.filter(({ band, mark }) => !band || board.seen.has(mark));
    if (told.length < 1) return;
    this.chat.sendSystemNotice(
      'adventure',
      encodeI18nList(
        told.map(({ piece }) => say('wakes', { name: saidNameOf(piece) })),
        '\n'
      )
    );
  }
}

/** Whether one who lies fallen comes round by itself in time, as one who regains no hit points does not. */
function comesRound(fighter: Fighter): boolean {
  return !hasBoon(fighter, 'unhealed');
}

function say(key: string, params: Record<string, unknown> = {}): string {
  return encodeI18nMessage(`feature.dungeonRun.said.${key}`, params);
}
