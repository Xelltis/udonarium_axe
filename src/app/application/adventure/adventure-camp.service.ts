import { inject, Injectable } from '@angular/core';
import type { AfreshNamed, AfreshPick } from '@axe/application/adventure/adventure-afresh.service';
import type { AdventureBoard } from '@axe/application/adventure/adventure-board.service';
import { AdventureJourneyService } from '@axe/application/adventure/adventure-journey.service';
import { AdventureRestService } from '@axe/application/adventure/adventure-rest.service';
import { AdventureStayService } from '@axe/application/adventure/adventure-stay.service';
import { countryWords, livingWords, paceWords, workOffered } from '@axe/application/adventure/camp-words';
import { type PickShelf, shelvesOf } from '@axe/application/adventure/pick-names';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { GameObject } from '@axe/core/sync/game-object';
import { NO_WORK, type Work, WORK_SHELVES, workKey, workShelfOf } from '@axe/domain/adventure/downtime';
import { keepCamp, keepFighters, type RunCast } from '@axe/domain/adventure/run-board';
import { readRunCamp, type RunCamp } from '@axe/domain/adventure/run-camp';
import { COPPER_A_GOLD } from '@axe/domain/adventure/run-pouch';
import type { RestBar } from '@axe/domain/adventure/run-time';
import { type Camper, SLEEPS_THROUGH, WATCH_HOURS, WATCHES, watchesOf } from '@axe/domain/adventure/watches';
import type { Battle } from '@axe/domain/rules5e/battle';
import type { AfreshAsked } from '@axe/domain/rules5e/choosing-afresh';
import { fareOf, foodIn, needsOf, PINTS_A_GALLON, SHORT_RATIONS, waterIn } from '@axe/domain/rules5e/fare';
import { countOf } from '@axe/domain/rules5e/gear-goods';
import { gearName } from '@axe/domain/rules5e/gear-names';
import { COUNTRIES, ERRANDS } from '@axe/domain/rules5e/journeys';
import { fullOf, LAMPS } from '@axe/domain/rules5e/lamps';
import { LIVING_COST, LIVINGS } from '@axe/domain/rules5e/living';
import { TRAVEL_PACES } from '@axe/domain/rules5e/travel-pace';

const GROUP = 'feature.dungeonRun.camp';

/** What each choice of how the party goes about it with no fight on goes by. */
const WATCH = 'camp-watch';
const EATS = 'camp-eats';
const ERRAND = 'camp-errand';
const PACE = 'camp-pace';
const LIGHTS = 'camp-lights';
const LIVING = 'camp-living';
const WORK = 'camp-work';

/** What stands for the usual in each of them. */
const AUTO = 'auto';
const ALL = 'all';
const NO_ERRAND = 'none';
const [LIT, DARK] = ['lit', 'dark'];

const OIL = 'oil';

/** One of those choices as it is laid out, what there is to choose from by its kinds. */
export interface CampPick extends Omit<AfreshPick, 'options' | 'isGrown'> {
  readonly shelves: readonly PickShelf[];
}

/** What so many days somewhere cost, in gold, and whether the party has that. */
export interface StayCost {
  readonly cost: number;
  readonly coins: number;
  readonly isPaid: boolean;
}

/** How the party goes about it with no fight on, as one of it may settle that, in the words of this screen. */
export interface CampSheet {
  /** How the nights and the way go: watches, meals, what each sees to, pace and lights. */
  readonly picks: readonly CampPick[];
  /** The kinds of country there are to travel over. */
  readonly countries: readonly AfreshNamed[];
  /** Whether the party may have its mounts gallop at the start of a journey, or null where not all of it rides. */
  readonly gallop: 'may' | 'tired' | null;
  /** How they live in days spent somewhere, and what those go to. */
  readonly stays: readonly CampPick[];
  /** How many days it takes till everything they are at is done, none where that is nothing. */
  readonly daysTillDone: number;
  readonly costOf: (days: number) => StayCost;
  /** What there is left to live and to see by, each told by itself; nothing where nobody counts it. */
  readonly left: readonly string[];
  /** Why the party may not leave now, or null where it may. */
  readonly bar: RestBar | null;
}

/**
 * How the party of an adventure goes about it with no fight on: who stands watch, who eats how much, how fast they go,
 * whether their lights burn as they rest, how they live and what they give their days to somewhere else; and has them
 * go on a journey, or stay somewhere for some days.
 */
@Injectable({ providedIn: 'root' })
export class AdventureCampService {
  private readonly rests = inject(AdventureRestService);
  private readonly stays = inject(AdventureStayService);
  private readonly journeys = inject(AdventureJourneyService);
  private readonly t = inject(TRANSLATE_FN);

  /** Whether somebody has any say in it: one of the party itself. */
  maySettle({ ally, band, fighter }: RunCast): boolean {
    return !ally && !band && !fighter.called;
  }

  /** How the party goes about it as things stand, as somebody may settle that. */
  sheetOf(board: AdventureBoard, one: RunCast): CampSheet {
    const { run, battle } = board;
    const camp = readRunCamp(run.camp);
    return {
      picks: [
        ...this.watchPick(board, one, camp),
        ...this.mealPick(battle, one),
        this.pick(
          ERRAND,
          this.say('errand.label'),
          camp.errands?.[one.mark] ?? NO_ERRAND,
          [NO_ERRAND, ...ERRANDS].map((id) => ({ id, name: this.say(`errand.${id}`) }))
        ),
        this.pick(
          PACE,
          this.say('pace.label'),
          camp.pace ?? 'plain',
          TRAVEL_PACES.map((id) => ({ id, name: paceWords(this.t, id) }))
        ),
        ...(battle.lights
          ? [
              this.pick(
                LIGHTS,
                this.say('lamps.label'),
                camp.dark ? DARK : LIT,
                [LIT, DARK].map((id) => ({ id, name: this.say(`lamps.${id}`) }))
              ),
            ]
          : []),
      ],
      countries: COUNTRIES.map((id) => ({ id, name: countryWords(this.t, id) })),
      gallop: this.journeys.gallopOf(board),
      stays: [
        this.pick(
          LIVING,
          this.say('livingLabel'),
          camp.living ?? 'modest',
          LIVINGS.map((id) => {
            const said = { living: livingWords(this.t, id), cost: LIVING_COST[id] / COPPER_A_GOLD };
            return { id, name: this.say('daily', said) };
          })
        ),
        this.workPick(board, one),
      ],
      daysTillDone: this.stays.daysTillDone(board),
      costOf: (days) => {
        const { cost, coins, isPaid } = this.stays.ahead(board, days);
        return { cost: cost / COPPER_A_GOLD, coins: coins / COPPER_A_GOLD, isPaid };
      },
      left: this.leftOf(board),
      bar: this.rests.barOf(board),
    };
  }

  /**
   * Has somebody settle how the party goes about it, or have it travel or stay somewhere, and answers whether what was
   * asked for is any of that.
   *
   * Asked of the seat that runs the adventure alone.
   */
  choose(board: AdventureBoard, one: RunCast, asked: AfreshAsked): boolean {
    if (!this.maySettle(one)) return false;
    if (asked.is === 'stay') this.stays.stay(board, asked.days);
    else if (asked.is === 'travel') this.journeys.go(board, asked);
    else return asked.is === 'pick' && this.settle(board, one, asked);
    return true;
  }

  private settle(board: AdventureBoard, one: RunCast, { id, option }: { id: string; option: string }): boolean {
    const { run } = board;
    const { mark, fighter } = one;
    const camp = readRunCamp(run.camp);
    const of = [...this.sheetOf(board, one).picks, ...this.sheetOf(board, one).stays].find((each) => each.id === id);
    if (!of?.shelves.some(({ options }) => options.some((each) => each.id === option))) return isOfCamp(id);
    const keep = (change: Partial<RunCamp>): void => GameObject.unwatched(() => keepCamp(run, { ...camp, ...change }));
    switch (id) {
      case WATCH: {
        const { [mark]: _, ...others } = camp.watches;
        keep({ watches: option === AUTO ? others : { ...others, [mark]: Number(option) } });
        break;
      }
      case EATS: {
        const { takes: _, ...fare } = fareOf(fighter);
        const short = SHORT_RATIONS.find((each) => each === option);
        fighter.fare = { ...fare, ...(short ? { takes: short } : {}) };
        GameObject.unwatched(() => keepFighters(run, [fighter]));
        break;
      }
      case ERRAND: {
        const { [mark]: _, ...others } = camp.errands ?? {};
        const errand = ERRANDS.find((each) => each === option);
        keep({ errands: errand ? { ...others, [mark]: errand } : others });
        break;
      }
      case PACE:
        keep({ pace: TRAVEL_PACES.find((each) => each === option) });
        break;
      case LIGHTS:
        keep({ dark: option === DARK ? true : undefined });
        break;
      case LIVING:
        keep({ living: LIVINGS.find((each) => each === option) });
        break;
      case WORK: {
        const { [mark]: _, ...others } = camp.works ?? {};
        keep({ works: option === NO_WORK ? others : { ...others, [mark]: option } });
        break;
      }
    }
    return true;
  }

  /** Which watch of the night somebody stands, for one who sleeps at all. */
  private watchPick(board: AdventureBoard, { mark }: RunCast, { watches }: RunCamp): CampPick[] {
    const campers: Camper[] = this.rests.campersOf(board);
    const camper = campers.find((each) => each.mark === mark);
    if (!camper || camper.repose === 'wakes') return [];
    const { [mark]: chosen, ...others } = watches;
    const byItself = watchesOf(campers, others).findIndex((each) => each.includes(mark));
    const auto = byItself < 0 ? this.say('watch.autoNone') : this.say('watch.auto', { hours: hoursOf(byItself) });
    const options = [
      { id: AUTO, name: auto },
      ...Array.from({ length: WATCHES }, (_, nth) => ({
        id: `${nth}`,
        name: this.say('watch.nth', { hours: hoursOf(nth) }),
      })),
      { id: `${SLEEPS_THROUGH}`, name: this.say('watch.none') },
    ];
    return [this.pick(WATCH, this.say('watch.label'), chosen === undefined ? AUTO : `${chosen}`, options)];
  }

  /** How much somebody eats of what it needs, where that is seen to. */
  private mealPick(battle: Battle, { fighter }: RunCast): CampPick[] {
    if (!battle.larder || needsOf(battle, fighter).food <= 0) return [];
    const options = [ALL, ...SHORT_RATIONS].map((id) => ({ id, name: this.say(`eats.${id}`) }));
    return [this.pick(EATS, this.say('eats.label'), fareOf(fighter).takes ?? ALL, options)];
  }

  /** What somebody gives the days of a stay to, by the kinds of it. */
  private workPick(board: AdventureBoard, one: RunCast): CampPick {
    const { all, chosen } = this.stays.worksFor(board, one);
    const optionOf = (work: Work): AfreshNamed => ({
      id: workKey(work),
      name: workOffered(this.t, board.words, work),
    });
    const shelves = WORK_SHELVES.flatMap((shelf): PickShelf[] => {
      const options = all.filter((work) => workShelfOf(work) === shelf).map(optionOf);
      return options.length > 0 ? [{ name: shelf ? this.say(`shelf.${shelf}`) : '', options }] : [];
    });
    const [first, ...rest] = shelves;
    const none = { id: NO_WORK, name: this.say('work.none') };
    const own = first?.name === '' ? [{ ...first, options: [none, ...first.options] }, ...rest] : shelves;
    return {
      id: WORK,
      label: this.say('workLabel'),
      value: chosen ? workKey(chosen) : NO_WORK,
      shelves: first?.name === '' ? own : [{ name: '', options: [none] }, ...shelves],
    };
  }

  /** What there is left to eat, to drink and to see by, where that is counted. */
  private leftOf({ battle, words }: AdventureBoard): string[] {
    const { larder, lights, goods } = battle;
    const counted = (id: string, count: number): string[] =>
      count > 0 ? [this.say('goods', { what: words.doing(gearName(id)), count })] : [];
    return [
      ...(larder
        ? [
            this.say('food', { food: rounded(foodIn(battle)) }),
            this.say('water', { water: rounded(waterIn(battle) / PINTS_A_GALLON) }),
          ]
        : []),
      ...(lights && !lights.endless
        ? [
            ...LAMPS.flatMap((id) => (fullOf(id) > 0 ? counted(id, countOf(goods, id)) : [])),
            ...counted(OIL, countOf(goods, OIL)),
          ]
        : []),
    ];
  }

  private pick(id: string, label: string, value: string, options: readonly AfreshNamed[]): CampPick {
    return { id, label, value, shelves: shelvesOf(options, this.t) };
  }

  private say(key: string, params?: Record<string, unknown>): string {
    return this.t(`${GROUP}.${key}`, params);
  }
}

function isOfCamp(id: string): boolean {
  return [WATCH, EATS, ERRAND, PACE, LIGHTS, LIVING, WORK].includes(id);
}

/** The hours of a night one of its watches is, counted from 1. */
function hoursOf(watch: number): string {
  return `${watch * WATCH_HOURS + 1}–${(watch + 1) * WATCH_HOURS}`;
}

function rounded(much: number): number {
  return Math.round(much * 10) / 10;
}
