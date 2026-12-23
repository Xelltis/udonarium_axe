import { inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureClockService } from '@axe/application/adventure/adventure-clock.service';
import { AdventureDeedsService } from '@axe/application/adventure/adventure-deeds.service';
import { AdventureRestService } from '@axe/application/adventure/adventure-rest.service';
import { AdventureShopService } from '@axe/application/adventure/adventure-shop.service';
import { dressFighter } from '@axe/application/adventure/battle-dress';
import { livingWords, workedOn } from '@axe/application/adventure/camp-words';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nList, encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { GameObject } from '@axe/core/sync/game-object';
import {
  type Asking,
  AT_BEST,
  daysTillDone,
  type Dweller,
  helpsWith,
  type Stay,
  stayFor,
  type Work,
  workKey,
  worksOf,
} from '@axe/domain/adventure/downtime';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import type { RestedFrom } from '@axe/domain/adventure/rest-stages';
import { keepCamp, keepCarried, keepFighters, keepPouch, type RunCast } from '@axe/domain/adventure/run-board';
import { readRunCamp } from '@axe/domain/adventure/run-camp';
import {
  coinsIn,
  COPPER_A_GOLD,
  intoPouch,
  readRunPouch,
  type RunPouch,
  withCoins,
} from '@axe/domain/adventure/run-pouch';
import { readRunOptions } from '@axe/domain/adventure/run-records';
import { DAY_S, LONG_REST_S } from '@axe/domain/adventure/run-time';
import type { StayDeed } from '@axe/domain/adventure/stay-stages';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import { type Beat, type Fighter, isHere, isUp } from '@axe/domain/rules5e/battle';
import { convalesce, MEND_DAYS, type MendWay } from '@axe/domain/rules5e/convalescing';
import { feast, skinsHold } from '@axe/domain/rules5e/fare';
import { allOf } from '@axe/domain/rules5e/gear-goods';
import { putOutAll } from '@axe/domain/rules5e/lamp-stock';
import type { Living } from '@axe/domain/rules5e/living';
import { cureAtRest } from '@axe/domain/rules5e/rest-cures';
import { mendAtRest } from '@axe/domain/rules5e/rest-mending';
import { tollOfRest } from '@axe/domain/rules5e/rest-toll';
import { hitDiceLeft, restLong } from '@axe/domain/rules5e/resting';
import { rollDie } from '@axe/domain/rules5e/rules-dice';

/** How the party lives where nothing is said of it. */
const LIVING: Living = 'modest';

/** The most days a stay is made of at once. */
export const MOST_DAYS = 365;

/** What a stay would come to as things stand, and whether the party has the money for it. */
export interface StayAhead extends Stay {
  readonly living: Living;
  readonly coins: number;
  readonly isPaid: boolean;
}

/**
 * The party of an adventure staying somewhere for some days, away from the place that is in: each of them gives its days
 * to what it chose (see `worksOf`), and they live as they chose to all the while, all of which is paid for out of what
 * they have. They have all they need to eat and to drink, rest long every night with nothing coming upon them, and are
 * back where they were after it.
 *
 * Asked of the seat that runs the adventure alone.
 */
@Injectable({ providedIn: 'root' })
export class AdventureStayService {
  private readonly boards = inject(AdventureBoardService);
  private readonly clock = inject(AdventureClockService);
  private readonly rests = inject(AdventureRestService);
  private readonly deeds = inject(AdventureDeedsService);
  private readonly shop = inject(AdventureShopService);
  private readonly chat = inject(ChatMessageService);
  private readonly t = inject(TRANSLATE_FN);

  constructor() {
    this.deeds.handle('stay', (run, deed) =>
      deed.at === 'begins' ? this.spend(run, deed) : this.lastNight(run, deed)
    );
  }

  /** What one of the party may give the days of a stay to, and what it chose of that, where that may yet be done. */
  worksFor({ run, battle, cast }: AdventureBoard, { mark, fighter }: RunCast): { all: Work[]; chosen?: Work } {
    const shop = { ...battle, market: readRunOptions(run.options).market };
    const { works = {} } = readRunCamp(run.camp);
    const own = worksOf(shop, fighter);
    const others = cast.flatMap((one) => {
      const key = works[one.mark];
      if (one.mark === mark || !key || one.fighter.dead || own.some((work) => workKey(work) === key)) return [];
      return worksOf(shop, one.fighter).filter((work) => workKey(work) === key);
    });
    const all = [...own, ...helpsWith(shop, fighter, own, others)];
    return { all, chosen: all.find((one) => workKey(one) === works[mark]) };
  }

  /** What so many days would come to, with everything there that is asked after for them. */
  ahead(board: AdventureBoard, days: number): StayAhead {
    return this.staying(board, days);
  }

  private staying(board: AdventureBoard, days: number, isThere = AT_BEST.isThere): StayAhead {
    const { run, battle } = board;
    const { living = LIVING, begun = {} } = readRunCamp(run.camp);
    const asking: Asking = { waits: this.waitsOf(run), isThere };
    const stay = stayFor(battle.edition, this.dwellersOf(board), { days, living, begun }, asking);
    const coins = coinsIn(readRunPouch(run.pouch));
    return { ...stay, living, coins, isPaid: coins >= stay.cost };
  }

  /** In how many days the materials of what they were not to be had for may be asked after again. */
  private waitsOf(run: DungeonRun): Asking['waits'] {
    const { now } = this.clock.timeOf(run);
    const { sought = {} } = readRunCamp(run.camp);
    return Object.fromEntries(Object.entries(sought).map(([key, till]) => [key, Math.ceil((till - now) / DAY_S)]));
  }

  /** How many days it takes till everything the party gives its days to is done once; none where it gives them to nothing. */
  daysTillDone(board: AdventureBoard): number {
    const { begun = {} } = readRunCamp(board.run.camp);
    return Math.min(MOST_DAYS, daysTillDone(this.dwellersOf(board), begun, this.waitsOf(board.run)));
  }

  /** Has the party stay somewhere for so many days, unless it may not leave now, or has not the money for it. */
  stay(board: AdventureBoard, days: number): void {
    if (days < 1 || days > MOST_DAYS || this.rests.barOf(board) !== null || !this.ahead(board, days).isPaid) return;
    this.deeds.do(board.run, { is: 'stay', at: 'begins', days });
  }

  /** Has all of a stay but its last night go by, and what the party did in it come of that. */
  private spend(run: DungeonRun, { days }: StayDeed): void {
    const board = this.boards.read(run);
    if (!board || this.rests.barOf(board) !== null) return;
    const { draw } = this.clock;
    const stay = this.staying(board, days, (chance) => rollDie(100, draw) <= chance);
    if (!stay.isPaid) return;
    const { battle } = board;
    const party = this.partyOf(board);
    const dwellers = this.dwellersOf(board);
    const before = Object.fromEntries(party.map(({ mark, fighter }) => [mark, standingOf(fighter)] as const));
    const lit = putOutAll(
      battle,
      party.map(({ fighter }) => fighter)
    );
    let nth = 0;
    const night = (): Beat[] => {
      nth++;
      return [...this.mend(board, dwellers, nth), ...this.sleep(board, party)];
    };
    const hurt = this.clock.pass(board, days * DAY_S - LONG_REST_S, { rests: true, away: 'lodged' }, night);
    if (hurt.length > 0) this.deeds.do(run, { is: 'harmed', bands: hurt });
    this.settle(board, stay, days);
    this.deeds.do(run, { is: 'stay', at: 'over', days, lit, before });
  }

  /** Has the last night of a stay go by, after which everybody wakes as from any long rest. */
  private lastNight(run: DungeonRun, { days, lit, before }: StayDeed): void {
    const board = this.boards.read(run);
    if (!board) return;
    const party = this.partyOf(board).filter(({ fighter }) => isUp(fighter));
    const beats = this.mend(board, this.dwellersOf(board), days);
    this.feed(board, party);
    GameObject.unwatched(() => {
      keepFighters(
        run,
        party.map(({ fighter }) => fighter)
      );
      keepCarried(run, board.battle);
    });
    this.rests.show(board, beats);
    const { now: from } = this.clock.timeOf(run);
    this.clock.rested(run, from);
    this.clock.goBy(run, LONG_REST_S, { rests: true, away: 'lodged' });
    const lay = Object.fromEntries(party.map(({ mark, fighter }) => [mark, fighter.hp] as const));
    this.deeds.do(run, { is: 'rest', kind: 'longRest', at: 'wakes', from, safe: true, before, lay, lit });
  }

  /** Has a night of a stay be over for the party, with all a long rest gives, and all it does about what ails them. */
  private sleep({ battle }: AdventureBoard, party: readonly RunCast[]): Beat[] {
    const { draw } = this.clock;
    const slept = party.map(({ fighter }) => fighter).filter(isUp);
    for (const one of slept) restLong(one, battle.edition);
    return [
      ...slept.flatMap((one) => tollOfRest(battle, one, draw)),
      ...cureAtRest(battle, draw, true),
      ...mendAtRest(battle, true),
    ];
  }

  /** Has those who give their days to getting well be the better for them, each time enough of them are over. */
  private mend({ battle, cast }: AdventureBoard, dwellers: readonly Dweller[], nth: number): Beat[] {
    if (nth % MEND_DAYS !== 0) return [];
    return dwellers.flatMap(({ mark, work }) => {
      const one = cast.find((each) => each.mark === mark);
      return one && work?.kind === 'mend' ? convalesce(battle, one.fighter, work.what as MendWay, this.clock.draw) : [];
    });
  }

  /** Has the party have had all it needs to eat and to drink, and its skins full. */
  private feed({ battle }: AdventureBoard, party: readonly RunCast[]): void {
    const eaters = party.map(({ fighter }) => fighter);
    feast(battle, eaters);
    for (const one of eaters) if (one.fare?.hungry) one.fare = { ...one.fare, hungry: undefined };
    if (battle.larder) battle.larder = { ...battle.larder, water: skinsHold(battle.goods) };
  }

  /** Writes down what a stay came to: what it cost, what was made and learnt in it, and how far the rest has come. */
  private settle(board: AdventureBoard, { cost, done, begun, living, missed, waits }: StayAhead, days: number): void {
    const { run, cast, words, battle } = board;
    let pouch: RunPouch = readRunPouch(run.pouch);
    pouch = withCoins(pouch, Math.max(0, coinsIn(pouch) - cost));
    const lines = [say('stayed', { days, living: livingWords(this.t, living), cost: cost / COPPER_A_GOLD })];
    const learners: RunCast[] = [];
    const armed: { readonly mark: string; readonly id: string; readonly count: number }[] = [];
    for (const { work, by, count } of done) {
      const who = cast.filter(({ mark }) => by.includes(mark));
      const names = {
        names: encodeI18nList(
          who.map(({ piece }) => saidNameOf(piece)),
          comma()
        ),
      };
      const { making } = work;
      if (making) {
        const many = making.count * count;
        if (making.as === 'arms') armed.push({ mark: by[0], id: making.id, count: many });
        else if (making.as === 'good')
          pouch = { ...pouch, goods: allOf(pouch.goods ?? battle.goods, { [making.id]: many }) };
        else pouch = intoPouch(pouch, { gold: 0, items: Array.from({ length: many }, () => making.id) });
        lines.push(say('stayMade', { ...names, what: workedOn(this.t, words, work), many }));
      } else if (work.kind === 'learn') {
        for (const { fighter } of who) fighter.learnt = [...new Set([...(fighter.learnt ?? []), work.what])];
        learners.push(...who);
        lines.push(say('stayLearnt', { ...names, what: workedOn(this.t, words, work) }));
      } else if (work.kind === 'ask') lines.push(say('stayAsked', { ...names, days }));
      else if (work.kind === 'trade') lines.push(say('stayPlied', { ...names }));
    }
    for (const { work, times } of missed)
      lines.push(say('stayMissed', { what: workedOn(this.t, words, work), times, chance: work.making?.chance }));
    const over = this.clock.timeOf(run).now + LONG_REST_S;
    const sought = Object.fromEntries(Object.entries(waits).map(([key, wait]) => [key, over + wait * DAY_S]));
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        keepPouch(run, pouch);
        const { begun: _, sought: __, ...camp } = readRunCamp(run.camp);
        keepCamp(run, {
          ...camp,
          ...(Object.keys(begun).length > 0 ? { begun } : {}),
          ...(Object.keys(sought).length > 0 ? { sought } : {}),
        });
        for (const { piece, fighter } of learners) dressFighter(piece, fighter, () => true, words);
        keepFighters(
          run,
          learners.map(({ fighter }) => fighter)
        );
      })
    );
    for (const { mark, id, count } of armed) {
      const now = this.boards.read(run);
      const maker = now?.cast.find((one) => one.mark === mark);
      if (now && maker) this.shop.handOver(now, maker, id, count);
    }
    this.chat.sendSystemNotice('adventure', encodeI18nList(lines, '\n'));
  }

  /** Those of the party who stay somewhere of their own will, and what each gives its days to. */
  private dwellersOf(board: AdventureBoard): Dweller[] {
    return this.partyOf(board).flatMap((one) => {
      const { mark, fighter, ally } = one;
      if (ally || fighter.called || fighter.dead || !isHere(fighter)) return [];
      return [{ mark, creature: fighter.creature, work: this.worksFor(board, one).chosen }];
    });
  }

  private partyOf({ cast }: AdventureBoard): RunCast[] {
    return cast.filter(({ band }) => !band);
  }
}

function standingOf(fighter: Fighter): RestedFrom {
  return { hp: fighter.hp, dice: hitDiceLeft(fighter) };
}

function comma(): string {
  return encodeI18nMessage('feature.dungeonRun.rules.comma');
}

function say(key: string, params: Record<string, unknown> = {}): string {
  return encodeI18nMessage(`feature.dungeonRun.said.${key}`, params);
}
