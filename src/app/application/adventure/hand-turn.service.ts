import { computed, DestroyRef, effect, inject, Injectable, linkedSignal, signal, untracked } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { HAND_END } from '@axe/application/adventure/adventure-turn.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TableToolInHandService } from '@axe/application/tabletop/table-tool-in-hand.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { callHandOrder } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { askGoingOn } from '@axe/domain/adventure/run-asks';
import type { RunCast } from '@axe/domain/adventure/run-board';
import { readRunFight } from '@axe/domain/adventure/run-records';
import { seatToAsk } from '@axe/domain/adventure/run-seat';
import { readRunTime } from '@axe/domain/adventure/run-time';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { type Battle, type Fighter, fighterOf, type PoisedFor } from '@axe/domain/rules5e/battle';
import { feetCarried } from '@axe/domain/rules5e/battle-ground';
import { bentKeyOf, type HandBend, type HandKeep, type HandThrough, readBentKey } from '@axe/domain/rules5e/bent-keys';
import type { AreaPick } from '@axe/domain/rules5e/blows';
import { asideUsesOf, atLeisure, hasAsides, itemsAside, mayActAside } from '@axe/domain/rules5e/casting-aside';
import { compassOf, type CompassWay, compelledWay } from '@axe/domain/rules5e/compelled';
import { feetLeft } from '@axe/domain/rules5e/conditions';
import { type HealingShared, healingShared, mostShareOf } from '@axe/domain/rules5e/divided-healing';
import {
  bendsOf,
  bentUseOf,
  HAND_COMPELLED,
  HAND_LET_HIT_GO,
  HAND_STAND,
  HAND_WALK,
  type HandHeights,
  handHeights,
  type HandOrder,
  type HandReach,
  handReach,
  type HandUse,
  handUsesOf,
  keepOf,
  likeliestCell,
  picksWith,
  picksWithout,
  type PoolDraw,
  poolDrawOf,
  type Prospect,
  prospectsOf,
  type Taken,
  takenBy,
  throughOf,
  waterChoicesBehind,
} from '@axe/domain/rules5e/hand';
import { type CarryChoice, carryChoiceOf } from '@axe/domain/rules5e/hand-carry';
import { thingPressed } from '@axe/domain/rules5e/hand-things';
import { HAND_POISE, poisesOf } from '@axe/domain/rules5e/poising';
import { bodyOf } from '@axe/domain/rules5e/possessing';
import type { Curable } from '@axe/domain/rules5e/rules-data';
import { aimedAs, sharedAnew, sharedEvenly, type ShotsShared } from '@axe/domain/rules5e/shots';
import { type Asked, mayAsk } from '@axe/domain/rules5e/telling';
import { mayStand } from '@axe/domain/rules5e/uses';
import type { WallLaid } from '@axe/domain/rules5e/walls';
import type { WaterChoices } from '@axe/domain/rules5e/water-choices';
import { piecesByKey } from '@axe/domain/scene/scene-cast';
import { TurnState } from '@axe/domain/tabletop/turn-state';

/** The lists that open over the rest of a hand: the spells, and what the party carries. */
export type HandList = 'spells' | 'items';

const NO_ITEMS: ReadonlySet<string> = new Set();

/** How long the seat that runs the adventure is given to do what was asked of it, before this one is told it did not. */
export const HEARD_MS = 2500;

/** What a hand points at, on the table or among what it may choose: somebody, by their mark, or a cell. */
export interface HandPoint {
  readonly who: string | null;
  readonly cell: number | null;
}

/** Pointed at nothing. */
export const NOWHERE: HandPoint = { who: null, cell: null };

export function isSamePoint(a: HandPoint, b: HandPoint): boolean {
  return a.who === b.who && a.cell === b.cell;
}

/**
 * Where what has been taken up would carry off what of somebody's (see `HandUse.carries`), as chosen so far: the
 * weapon, the one they would miss most unless another is chosen, and the cell, with how many feet that is from them;
 * either null until there is one to carry, or one is chosen. One carried off themselves may be lifted over the cell as
 * high as `lift`, which nothing is chosen for while it is nought; they are where `isLifted` is chosen.
 */
export interface HandCarry extends CarryChoice {
  /** The cell the one it is turned on stands on, by the first cell of their space. */
  readonly here: number;
  readonly item: string | null;
  readonly cell: number | null;
  readonly feet: number | null;
  readonly lift: number;
  readonly isLifted: boolean;
}

/** One of those an area put at a cell catches that its caster may pick, and whether the hand has them on. */
export interface HandPickOne {
  readonly who: string;
  readonly isFriend: boolean;
  readonly isOn: boolean;
  /** Whether it is not where it is put, and only told of to be left alone there after (see `TakenOne.isBeyond`). */
  readonly isBeyond?: true;
}

/**
 * Whom what has been taken up, put at a cell, is cast on of those its area catches, as picked so far (see
 * `HandUse.picks`): it is cast on those on, and those off are left out of it where its caster chooses whom it is
 * cast on, and spared it where its caster spares whom it picks. Those it catches whom its caster may not pick are no
 * part of it, as they are cast on whatever is picked.
 */
export interface HandPicks {
  readonly by: AreaPick['by'];
  /** How many may be picked at most, or null for any number. */
  readonly most: number | null;
  readonly ones: readonly HandPickOne[];
  /** How many are on. */
  readonly on: number;
  /** Whether as many are picked as may be: those on, where they are chosen; those off, where they are spared. */
  readonly isFull: boolean;
  /** Whether it may be cast as picked: on anybody at all, where those on are those it is cast on. */
  readonly isReady: boolean;
  /** How many times one more has been picked than may be since the area was put there (see `togglePick`). */
  readonly refused: number;
}

/** Those picked or left out by hand of whom an area catches, and how often one more was refused. */
export interface PicksToggled {
  readonly on: ReadonlyMap<string, boolean>;
  readonly refused: number;
}

/** Nobody picked or left out by hand yet. */
export const NONE_TOGGLED: PicksToggled = { on: new Map(), refused: 0 };

/** The same of an area put at a cell. */
interface Toggled extends PicksToggled {
  readonly cell: number;
}

/** What is chosen of what is carried off: the weapon, the cell it is put on, and whether whoever is put is lifted. */
export interface CarryAsked {
  readonly item?: string;
  readonly cell?: number;
  readonly lifted?: boolean;
}

/** Whose turn this seat's hand plays, and how far the fight has come. */
interface HandAt {
  readonly run: DungeonRun;
  readonly who: string;
  /** How many things were done in the fight, or with none on, the time in the story of the adventure. */
  readonly nth: number;
  /** Whether no fight is on, and it is somebody of the party who is to cast or do something of its own. */
  readonly isAside: boolean;
  readonly isShowing: boolean;
  /** Whether somebody is being asked what they do in the middle of what was done last. */
  readonly isAsking: boolean;
  /** Whether the hand has the piece off the table now. */
  readonly isCarried: boolean;
  /** What the party carries as it is written down, with no fight on: what is found then changes what there is to do. */
  readonly pouch: string;
}

function isSameAt(a: HandAt | null, b: HandAt | null): boolean {
  if (!a || !b) return a === b;
  return (
    a.run === b.run &&
    a.who === b.who &&
    a.nth === b.nth &&
    a.isAside === b.isAside &&
    a.isShowing === b.isShowing &&
    a.isAsking === b.isAsking &&
    a.isCarried === b.isCarried &&
    a.pouch === b.pouch
  );
}

/** A turn this seat's hand plays, as everything stands now. */
export interface HandTurn {
  readonly board: AdventureBoard;
  /**
   * The fight with only those in it this reader may know of, and for one of the party, the foes about who
   * are no part of it as well: struck at, they come into it.
   */
  readonly battle: Battle;
  readonly current: RunCast;
  readonly nth: number;
  /** Whether no fight is on, and it is what whoever this is casts and does of its own then (see `asideUsesOf`). */
  readonly isAside: boolean;
  /**
   * Those of the party this seat plays who have something of their own to cast or do with no fight on, this one too.
   */
  readonly casters: readonly RunCast[];
  readonly uses: readonly HandUse[];
  /** What it may get ready to do with its reaction, once it is chosen that it does (see `poisesOf`). */
  readonly poises: readonly HandUse[];
  /**
   * Where it may be walked to, of the ground this reader is shown; nowhere with no fight on, as pieces are carried
   * then.
   */
  readonly reach: HandReach;
  /** The same for walking up to whom something is turned on, which with no fight on is as far as it likes. */
  readonly comes: HandReach;
  /** The feet it has left to walk. */
  readonly feet: number;
  /** How high up they may mean to be as they go; null for one who goes over the ground, and with no fight on. */
  readonly heights: HandHeights | null;
  readonly mayStand: boolean;
  /** The spell that compels it to move some way before it may walk, by its id, and that way; null for none. */
  readonly compelled: { readonly spell: string; readonly way: CompassWay } | null;
}

/**
 * The turn this seat's hand plays in a fight of an adventure: what it may have the one whose turn it is do,
 * what it has chosen and is yet to point at, and the asking of it. With no fight on it is what somebody of the party
 * casts and does of its own, once a seat that plays them has called for that (see {@link HandTurnService.callFor}).
 *
 * Nothing is done here. Whatever is chosen is asked of the seat that runs the adventure, and what came of it
 * comes back as the fight does.
 */
@Injectable({ providedIn: 'root' })
export class HandTurnService {
  private readonly adventure = inject(AdventureRunService);
  private readonly boards = inject(AdventureBoardService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly snackbar = inject(SnackbarService);
  private readonly store = inject(ObjectStore);
  private readonly tools = inject(TableToolInHandService);
  private readonly turns = inject(TurnOrderService);
  private readonly vision = inject(VisionService);
  private readonly t = inject(TRANSLATE_FN);

  /** What was asked for last and has not been answered, by how far the fight had come then. */
  private readonly asked = signal<{ readonly who: string; readonly nth: number } | null>(null);
  private askedTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly chosen = signal<{ readonly who: string; readonly key: string } | null>(null);
  private readonly chosenWho = signal<readonly string[]>([]);
  private readonly sharesOut = signal(false);
  /** How the shots of a spell have been shared out by hand among those picked out, or null while nobody has. */
  private readonly sharedByHand = signal<ShotsShared | null>(null);
  /** The hit points of a spell that divides them named by hand for those picked out, by whom they are for. */
  private readonly dividedByHand = signal<HealingShared>(new Map());
  private readonly turnsOnAny = signal(false);
  /** What has been chosen to draw out of a store of healing for the one pressed, where anything has. */
  private readonly drawing = signal<Pick<HandOrder, 'amount' | 'cures'>>({});
  /** Where what is carried off from the one pressed has been chosen to go, and which weapon, where anything has. */
  private readonly carrying = signal<CarryAsked>({});
  /**
   * Those picked or left out by hand of whom an area put at a cell catches, where its caster picks them, and how
   * often one more was refused there than may be.
   */
  private readonly toggles = signal<Toggled | null>(null);
  /** Whose turn it is in which what to get ready to do is being chosen, or null while nothing is. */
  private readonly readying = signal<string | null>(null);
  private readonly awaiting = signal<PoisedFor>('near');
  /** What an enemy is to do for what is chosen to be done then. */
  readonly awaited = this.awaiting.asReadonly();
  /** What whoever casts what has been chosen says with it, where it has others do what it is told in words. */
  private readonly saying = signal<Asked | null>(null);
  private readonly pointing = signal(NOWHERE, { equal: isSamePoint });
  /** What is pointed at now, for what would come of it to be seen before it is done. */
  readonly pointed = this.pointing.asReadonly();
  private readonly offering = signal<{ readonly who: string; readonly nth: number; readonly cell: number } | null>(
    null
  );

  /**
   * The cell a walk was put down at that would draw a blow, asked about before it is done, while the turn
   * it was put down in goes on; null for none.
   */
  readonly offered = computed<number | null>(() => {
    const at = this.at();
    const offer = this.offering();
    return at && offer?.who === at.who && offer.nth === at.nth ? offer.cell : null;
  });

  /** Whether a fight is on in the adventure, or null while there is no adventure. */
  private readonly isFighting = computed(() => {
    const run = this.adventure.run();
    return run && readRunFight(run.fight) !== null;
  });

  /**
   * Who of the party is to cast or do something of its own with no fight on, by its mark, or null for nobody: called
   * for again once a fight has come between.
   */
  private readonly aside = linkedSignal<boolean | null, string | null>({
    source: this.isFighting,
    computation: () => null,
  });

  private readonly leading = signal<HandList>('spells');
  /** The list to be out over the rest of what somebody does with no fight on, before anything of it is taken up. */
  readonly led = this.leading.asReadonly();

  private readonly at = computed<HandAt | null>(
    () => {
      const run = this.adventure.run();
      const aside = this.aside();
      if (!run || run.isPaused) return null;
      const fight = readRunFight(run.fight);
      if (!fight) return this.atAside(run, aside);
      this.objectChange.versionOf('TurnState')();
      const piece = this.store.get(this.turns.currentIdentifier);
      if (!(piece instanceof GameCharacter) || this.turns.phase !== 'acting') return null;
      this.objectChange.versionOf(piece.identifier)();
      if (
        fight.second === 'due' ||
        fight.who !== piece.sceneKey ||
        fight.round !== Math.max(1, TurnState.instance.round)
      )
        return null;
      const hand = this.adventure.handOn(piece);
      if (!hand || hand.actsByItself || !this.adventure.mayPlay(piece)) return null;
      return {
        run,
        who: fight.who,
        nth: fight.nth,
        isAside: false,
        isShowing: fight.busy,
        isAsking: askGoingOn(run) !== null,
        isCarried: this.isCarried(piece),
        pouch: '',
      };
    },
    { equal: isSameAt }
  );

  /**
   * The turn this seat's hand plays, as it stood before whatever is still being shown or somebody is asked about, and,
   * while the hand carries the piece, before it took it up; null for nobody's.
   */
  private readonly stood = linkedSignal<HandAt | null, HandTurn | null>({
    source: this.at,
    computation: (at, previous) => {
      if (!at) return null;
      const before = previous?.value;
      const isHeld = at.isShowing || at.isAsking || at.isCarried;
      return isHeld && before?.current.mark === at.who ? before : this.read(at);
    },
  }).asReadonly();

  /** How high up the one who goes through the air was chosen to be as they go, and when; as high as they are for none. */
  private readonly aiming = signal<{ who: string; nth: number; up: number } | null>(null);

  /** How many feet off the ground whose turn it is means to be as they go; null for one who goes over the ground. */
  readonly aloft = computed<number | null>(() => {
    const stood = this.stood();
    if (!stood?.heights) return null;
    const aiming = this.aiming();
    const isNow = aiming?.who === stood.current.mark && aiming.nth === stood.nth;
    return isNow ? aiming.up : stood.heights.now;
  });

  /** The turn this seat's hand plays, with the ground laid out that is come to as high up as was chosen. */
  readonly turn = computed<HandTurn | null>(() => {
    const stood = this.stood();
    const aloft = this.aloft();
    if (!stood?.heights || aloft === null || aloft === stood.heights.now) return stood;
    const reach = this.shownOf(stood.board, handReach(stood.battle, stood.current.fighter, aloft));
    return { ...stood, reach, comes: reach };
  });

  /**
   * The turn as it is laid out on the table to be played from: the same, but nobody's while a tool has the
   * presses on the table, for what would be pressed, drawn or said of it to stand back for the tool.
   */
  readonly laidOut = computed(() => (this.tools.isInHand() ? null : this.turn()));

  /**
   * Whether what was done last is still being shown, or what was asked for has yet to be done, as while somebody is
   * asked what they do in the middle of it.
   */
  readonly isBusy = computed(() => this.isDoing() || (this.at()?.isAsking ?? false));

  /** Whether something is being done that nobody has to answer first for it to go on. */
  private readonly isDoing = computed(() => {
    const at = this.at();
    const asked = this.asked();
    return at !== null && !at.isAsking && (at.isShowing || (asked?.who === at.who && asked.nth === at.nth));
  });

  /** Whose turn is being played, by their mark. */
  private readonly whose = computed(() => this.at()?.who);
  /** Whether that turn is to be done with as soon as nothing is being done in it any more. */
  private readonly endsNext = linkedSignal({ source: this.whose, computation: () => false });

  /** Whether it is being chosen what to get ready to do, out of what may be, in place of what to do now. */
  readonly isPoising = computed(() => {
    const turn = this.turn();
    return turn !== null && turn.poises.length > 0 && this.readying() === turn.current.mark;
  });

  /** What there is to take up now: everything there is to do, or while that is chosen, to get ready to do. */
  readonly offers = computed<readonly HandUse[]>(() => {
    const turn = this.turn();
    return (this.isPoising() ? turn?.poises : turn?.uses) ?? [];
  });

  /** What has been chosen and is yet to be pointed at something, or null. */
  readonly armed = computed<HandUse | null>(() => {
    const turn = this.turn();
    const chosen = this.chosen();
    if (!turn || chosen?.who !== turn.current.mark) return null;
    return this.offerBy(turn, chosen.key);
  });

  /** The ways the spell that has been chosen may be bent before it is cast, or is, none for anything else. */
  readonly bends = computed<readonly HandBend[]>(() => {
    const turn = this.turn();
    const armed = this.armed();
    if (!turn || !armed) return [];
    const all = bendsOf(turn.battle, turn.current.fighter, armed.key);
    return this.isPoising() ? all.filter(({ way }) => way !== 'quickened') : all;
  });

  /** What there is to settle of the water the spell that has been chosen rules, null where it rules none. */
  readonly waters = computed<WaterChoices | null>(() => {
    const turn = this.turn();
    const armed = this.armed();
    return turn && armed ? waterChoicesBehind(turn.battle, turn.current.fighter, armed.key) : null;
  });

  /** Casting the spell that has been chosen into a guardian for that to hold it, where that may be done, or is. */
  readonly keeping = computed<HandKeep | null>(() => {
    const turn = this.turn();
    const armed = this.armed();
    return turn && armed && !this.isPoising() ? keepOf(turn.battle, turn.current.fighter, armed.key) : null;
  });

  /**
   * Casting the spell that has been chosen from the space of the one through whose senses its caster perceives, where
   * that may be done, or is.
   */
  readonly through = computed<HandThrough | null>(() => {
    const turn = this.turn();
    const armed = this.armed();
    return turn && armed && !this.isPoising() ? throughOf(turn.battle, turn.current.fighter, armed.key) : null;
  });

  /** Whether what has been chosen is being shared out among several, picked out one by one before it is done. */
  readonly isPicking = computed(() => {
    const armed = this.armed();
    return armed !== null && (armed.most > 1 || armed.alone === true) && this.sharesOut();
  });

  /**
   * Those what has been chosen may be turned on, each with what there is to look forward to: only those in
   * reach already where it is shared out among several, as one walk cannot be up to each of them.
   */
  readonly prospects = computed<readonly Prospect[]>(() => {
    const turn = this.turn();
    const armed = this.armed();
    if (!turn || !armed || this.isPoising()) return [];
    const [first] = this.chosenWho();
    const more = { first, whoever: this.isAtAnybody() };
    const all = prospectsOf(turn.battle, turn.current.fighter, armed.key, turn.comes, more);
    return this.isPicking() ? all.filter(({ feet }) => feet === 0) : all;
  });

  /** Those picked out so far for something that may be turned on several at once. */
  readonly picked = computed<readonly string[]>(() => {
    const names = this.prospects().map(({ who }) => who);
    return this.chosenWho().filter((who) => names.includes(who));
  });

  /**
   * How many shots of what has been chosen go at each of those picked out, as shared out by hand or else evenly; null
   * where it has none to share out among them (see `HandUse.shots`).
   */
  readonly shots = computed<ShotsShared | null>(() => {
    const shots = this.armed()?.shots;
    const picked = this.picked();
    if (!shots || !this.isPicking() || picked.length === 0) return null;
    const byHand = this.sharedByHand();
    const isAsPicked = byHand?.size === picked.length && picked.every((who) => byHand.has(who));
    return isAsPicked ? byHand : sharedEvenly(shots, picked);
  });

  /**
   * How many of the hit points what has been chosen divides go to each of those picked out, as named by hand or else by
   * need; null where it divides none among them (see `HandUse.divides`).
   */
  readonly divided = computed<HealingShared | null>(() => {
    const { divides, toHalf } = this.armed() ?? {};
    const ones = this.pickedOnes();
    return divides === undefined || ones.length === 0
      ? null
      : healingShared(divides, ones, this.dividedByHand(), toHalf);
  });

  private readonly pickedOnes = computed(() => {
    const battle = this.turn()?.battle;
    return battle ? this.picked().flatMap((who) => fighterOf(battle, who) ?? []) : [];
  });

  /** What something put at a place, or going out from where it is done, would take in as it is pointed now. */
  readonly taken = computed<Taken | null>(() => {
    const asks = this.armed()?.asks;
    const { cell } = this.pointing();
    if (asks === 'around') return this.takenAt(this.turn()?.current.fighter.at ?? -1);
    return asks === 'place' && cell !== null ? this.takenAt(cell) : null;
  });

  /** Those waiting for whatever is being done to be over. */
  private waiting: (() => void)[] = [];

  constructor() {
    effect(() => {
      if (!this.isDoing()) for (const tell of this.waiting.splice(0)) tell();
    });
    effect(() => {
      if (!this.endsNext() || this.isBusy()) return;
      untracked(() => {
        this.endsNext.set(false);
        this.end();
      });
    });
    inject(DestroyRef).onDestroy(() => this.stopWaiting());
  }

  /**
   * Settles once nothing asked for is yet to be done, nor anything done being shown, or once somebody is asked what
   * they do in the middle of it, which there is no telling how long they think about.
   */
  quiet(): Promise<void> {
    return this.isDoing() ? new Promise((tell) => this.waiting.push(tell)) : Promise.resolve();
  }

  /** What there is to take up now by its key, its spell bent before it is cast where the key says so. */
  private offerBy({ battle, current: { fighter } }: HandTurn, wanted: string): HandUse | null {
    const found = this.offers().find(({ key, isReady }) => isReady && key === wanted);
    if (found) return found;
    const bent = bentUseOf(battle, fighter, wanted);
    if (!bent || !this.isPoising()) return bent;
    const plain = this.offers().find(({ key, isReady }) => isReady && key === readBentKey(wanted).base);
    return plain ? { ...plain, key: wanted } : null;
  }

  /** Has the spell that has been taken up bent another way before it is cast, by the key of that. */
  bend(key: string): void {
    const turn = this.turn();
    const use = turn && this.offerBy(turn, key);
    if (use && use.key !== this.armed()?.key) this.choose(use);
  }

  /** Takes up what has been taken up at another level or another way, its spell bent as it was as far as it may be. */
  chooseInstead(use: HandUse): void {
    const turn = this.turn();
    const { ids: had } = readBentKey(this.armed()?.key ?? '');
    const { base, ids } = readBentKey(use.key);
    this.choose((turn && this.offerBy(turn, bentKeyOf(base, [...new Set([...ids, ...had])]))) ?? use);
  }

  /**
   * Takes up something to do: done at once in a fight where there is nothing to point at nor any way of doing it to
   * choose, and otherwise held until it is pointed at something, or is done the way chosen (see {@link doAsChosen}).
   * Taken up again, it is put down. Getting ready to do something has what that is chosen next, which is asked for with
   * {@link getReady}.
   */
  choose(use: HandUse): void {
    if (!use.isReady || this.isBusy()) return;
    if (use.sort === 'poise') {
      this.putDown();
      this.readying.set(this.turn()?.current.mark ?? null);
      return;
    }
    const turn = this.turn();
    const isToChoose =
      turn !== null &&
      (turn.isAside ||
        use.asking !== undefined ||
        isOneOfSeveral(turn.uses, use) ||
        bendsOf(turn.battle, turn.current.fighter, use.key).length > 0 ||
        keepOf(turn.battle, turn.current.fighter, use.key) !== null ||
        throughOf(turn.battle, turn.current.fighter, use.key) !== null);
    if (use.asks === 'nothing' && !isToChoose) {
      this.ask({ key: use.key });
      return;
    }
    if (!turn) return;
    if (this.armed()?.key === use.key) {
      if (this.isPoising()) this.chosen.set(null);
      else this.putDown();
      return;
    }
    this.offering.set(null);
    this.toggles.set(null);
    this.turnsOnAny.set(false);
    this.chosen.set({ who: turn.current.mark, key: use.key });
    this.sharesOut.set(use.asks === 'ally' && (use.most > 1 || use.alone === true));
    this.chosenWho.set(this.likeliest(use));
    this.sharedByHand.set(null);
    this.dividedByHand.set(new Map());
    const isElsewhere = use.asks === 'place' && !this.isPoising();
    const cell = isElsewhere ? likeliestCell(turn.battle, turn.current.fighter, use.key) : null;
    this.pointing.set({ who: null, cell });
  }

  /** Does what has been taken up that is pointed at nothing, the way chosen for it. */
  doAsChosen(): void {
    const armed = this.armed();
    if (armed?.asks === 'nothing') this.ask({ key: armed.key });
  }

  /**
   * What a press at a point means: whom or where it was made, or where what has been taken up may not be turned on that
   * but on a thing that is there, as the webs that hold a friend, that thing.
   */
  aimedAt(at: HandPoint): HandPoint {
    const turn = this.turn();
    const prospects = this.prospects();
    if (!turn || prospects.length < 1 || prospects.some(({ who }) => who === at.who)) return at;
    const who = thingPressed(
      turn.battle,
      prospects.map((one) => one.who),
      at
    );
    return who === undefined ? at : { who, cell: at.cell };
  }

  /** Points at something, with nothing done yet. */
  point(at: HandPoint): void {
    this.pointing.set(at);
  }

  /** Chooses what is to come to pass for what is got ready to be done then. */
  await(what: PoisedFor): void {
    this.awaiting.set(what);
  }

  /** Gets ready to do what has been taken up once what was chosen comes to pass, at a cell where it goes or is put there. */
  getReady(at?: number): void {
    const armed = this.armed();
    if (!armed || !this.isPoising()) return;
    this.ask(this.asReady({ key: armed.key, ...(at === undefined ? {} : { at }) }));
  }

  /** An order as it is asked for: to be got ready for what was chosen, where that is what is being done. */
  private asReady(order: HandOrder): HandOrder {
    return this.isPoising() ? { ...order, key: `${HAND_POISE}/${this.awaiting()}/${order.key}` } : order;
  }

  /** Puts down whatever has been taken up, and a walk asked about, with the choosing of what to get ready to do. */
  putDown(): void {
    this.readying.set(null);
    this.offering.set(null);
    this.chosen.set(null);
    this.chosenWho.set([]);
    this.sharedByHand.set(null);
    this.carrying.set({});
    this.saying.set(null);
    this.pointing.set(NOWHERE);
  }

  /** Whether what has been taken up may be turned on those of the other side as well just now (see `HandUse.whoever`). */
  readonly isAtAnybody = this.turnsOnAny.asReadonly();

  /** Has what has been taken up turned on those of the other side as well, or on those it is looked to be alone. */
  turnOnAny(isAny: boolean): void {
    this.turnsOnAny.set(isAny);
    this.chosenWho.set([]);
    this.sharedByHand.set(null);
  }

  /** Has what has been taken up shared out among several, or turned on one again. */
  shareOut(isShared: boolean): void {
    this.sharesOut.set(isShared);
    this.chosenWho.set([]);
    this.sharedByHand.set(null);
  }

  /**
   * Turns what has been taken up on somebody, walking up to them first where they are out of reach; what heals
   * out of a store, with what has been chosen to draw on it, and not at all where that is nothing; what carries off
   * something of theirs, to the cell chosen for it, lifted as chosen, and not at all before one is: the cell they
   * stand on is chosen then, where it may be.
   */
  turnOn(who: string): void {
    const armed = this.armed();
    const prospect = this.prospects().find((one) => one.who === who);
    if (!armed || !prospect) return;
    const drawn = this.drawOf(who);
    if (drawn && drawn.amount + drawn.cures.length < 1) return;
    const carry = this.carryOf(who);
    if (carry && carry.cell === null) {
      this.carry({ cell: carry.here });
      return;
    }
    this.ask({
      key: armed.key,
      targets: [who],
      ...(prospect.feet > 0 ? { to: prospect.from } : {}),
      ...(drawn ? { amount: drawn.amount, cures: drawn.cures } : {}),
      ...(carry ? carriedTo(carry) : {}),
    });
  }

  /**
   * Where what has been taken up would carry off something of somebody's, as chosen since they were pressed (see
   * {@link HandCarry}), from where the one whose turn it is would stand to do it; null where it carries nothing off.
   */
  carryOf(who: string): HandCarry | null {
    const turn = this.turn();
    const armed = this.armed();
    const prospect = this.prospects().find((one) => one.who === who);
    const target = turn && fighterOf(turn.battle, who);
    if (!turn || !armed || !prospect || !target) return null;
    const from = prospect.feet > 0 ? prospect.from : turn.current.fighter.at;
    const choice = carryChoiceOf(turn.battle, turn.current.fighter, armed, who, from);
    if (!choice) return null;
    const { item, cell, lifted } = this.carrying();
    const at = cell !== undefined && choice.cells.includes(cell) ? cell : null;
    const lift = at === null ? 0 : choice.liftAt(at);
    return {
      ...choice,
      here: target.at,
      item: item !== undefined && choice.weapons.includes(item) ? item : (choice.weapons[0] ?? null),
      cell: at,
      feet: at === null ? null : feetCarried(turn.battle.ground.grid, target, { at, span: choice.span }),
      lift,
      isLifted: lifted === true && lift > 0,
    };
  }

  /**
   * Chooses which weapon of the one pressed to carry off, the cell to put it down on, or whether to lift whom it puts
   * there, keeping what else was chosen.
   */
  carry(asked: CarryAsked): void {
    this.carrying.update((now) => ({ ...now, ...asked }));
  }

  /**
   * What what has been taken up would draw out of the store of healing it heals out of for somebody, as chosen so far
   * since they were pressed; null where it heals out of none.
   */
  drawOf(who: string): PoolDraw | null {
    const turn = this.turn();
    const armed = this.armed();
    if (!turn || !armed) return null;
    return poolDrawOf(turn.battle, turn.current.fighter, armed.key, who, this.drawing());
  }

  /**
   * Forgets what was chosen to draw out of a store, and where to carry off what of whom, as somebody is pressed, for
   * them to be healed of all they miss, and to be chosen for afresh.
   */
  drawAfresh(): void {
    this.drawing.set({});
    this.carrying.set({});
    this.toggles.set(null);
  }

  /** Chooses how many points to heal the one pressed with out of a store, and which of their conditions to end. */
  draw(asked: { readonly amount: number; readonly cures: readonly Curable[] }): void {
    this.drawing.set(asked);
  }

  /**
   * Picks somebody out among those something is to be turned on, or leaves them out again. Picked out, they put out
   * whoever is too far from them for it to be turned on both at once (see `picksWith`).
   */
  pick(who: string): void {
    const armed = this.armed();
    const turn = this.turn();
    if (!armed || !turn || !this.isPicking() || !this.prospects().some((one) => one.who === who)) return;
    const picked = this.picked();
    const { battle, current } = turn;
    const { key, most } = armed;
    this.sharedByHand.set(null);
    this.chosenWho.set(
      picked.includes(who)
        ? picksWithout(battle, current.fighter, key, picked, who)
        : picksWith(battle, current.fighter, key, picked, who, most)
    );
  }

  /** Whether one shot more may go at somebody picked out, or one fewer (see {@link shareAnew}). */
  mayShareAnew(who: string, by: 1 | -1): boolean {
    const shots = this.shots();
    return shots !== null && sharedAnew(shots, who, by) !== null;
  }

  /** Has one shot more go at somebody picked out, or one fewer, out of or over to another’s (see `sharedAnew`). */
  shareAnew(who: string, by: 1 | -1): void {
    const shots = this.shots();
    const anew = shots && sharedAnew(shots, who, by);
    if (anew) this.sharedByHand.set(anew);
  }

  /** The most hit points of those divided that one picked out may be named (see `mostShareOf`). */
  mostFor(who: string): number {
    const ones = this.pickedOnes();
    const one = ones.find(({ id }) => id === who);
    const { divides = 0, toHalf } = this.armed() ?? {};
    return one ? mostShareOf(divides, one, ones, this.dividedByHand(), toHalf) : 0;
  }

  /** Names how many of the hit points divided go to somebody picked out, one at least and no more than they may get. */
  divide(who: string, share: number): void {
    const most = this.mostFor(who);
    if (most < 1 || !Number.isFinite(share)) return;
    this.dividedByHand.update((named) => new Map(named).set(who, Math.min(most, Math.max(1, Math.round(share)))));
  }

  /**
   * Turns what has been taken up on those picked out, each named once for every shot that goes at them where it has
   * some to share out (see {@link shots}), or with the hit points each gets where it divides some (see
   * {@link divided}), or does it alone where it may be done so (see `HandUse.alone`).
   */
  turnOnPicked(): void {
    const armed = this.armed();
    if (!armed || !(armed.alone || this.picked().length > 0)) return;
    const shots = this.shots();
    const divided = this.divided();
    this.ask({
      key: armed.key,
      targets: shots ? aimedAs(shots) : this.picked(),
      ...(divided ? { shares: this.picked().map((who) => divided.get(who) ?? 1) } : {}),
    });
  }

  /** What has been taken up would take in, turned on a cell; null where it cannot be. */
  takenAt(cell: number): Taken | null {
    const turn = this.turn();
    const armed = this.armed();
    if (!turn || !armed || (armed.asks !== 'place' && armed.asks !== 'around')) return null;
    const { fighter } = turn.current;
    return takenBy(turn.battle, fighter, armed.key, armed.asks === 'around' ? fighter.at : cell);
  }

  /**
   * Whom what has been taken up, put at a cell, is cast on of those its area catches, as picked so far, which is as
   * its caster would pick for itself where nothing is (see {@link HandPicks}); null where its caster picks nobody.
   */
  picksAt(cell: number): HandPicks | null {
    const taken = this.armed()?.picks ? this.takenAt(cell) : null;
    const toggled = this.toggles();
    return taken && picksOver(taken, toggled?.cell === cell ? toggled : NONE_TOGGLED);
  }

  /**
   * Has somebody an area put at a cell catches on or off what has been taken up (see {@link picksAt}), unless that
   * would pick one more than may be, which is refused and counted (see `HandPicks.refused`).
   */
  togglePick(cell: number, who: string): void {
    const picks = this.picksAt(cell);
    const toggled = this.toggles();
    if (!picks) return;
    this.toggles.set({ cell, ...toggledOver(picks, toggled?.cell === cell ? toggled : NONE_TOGGLED, who) });
  }

  /** Turns what has been taken up on a cell, on those picked of whom its area catches where its caster picks them. */
  turnOnCell(cell: number): void {
    const armed = this.armed();
    const picks = this.picksAt(cell);
    if (!armed || !this.takenAt(cell) || (picks && !picks.isReady)) return;
    if (this.isPoising()) {
      this.getReady(cell);
      return;
    }
    this.ask({ key: armed.key, ...(armed.asks === 'around' ? {} : { at: cell }), ...(picks ? pickedOf(picks) : {}) });
  }

  /** Casts what has been taken up with the wall of it laid as that is. */
  layWall(wall: WallLaid): void {
    const armed = this.armed();
    if (armed?.asks === 'wall') this.ask(this.asReady({ key: armed.key, wall }));
  }

  /** Casts what has been taken up at several places at once, on those picked of whom it catches there. */
  putAtPlaces(points: readonly number[], picks: HandPicks | null): void {
    const armed = this.armed();
    if (armed?.asks !== 'places') return;
    this.ask(this.asReady({ key: armed.key, points, ...(picks ? pickedOf(picks) : {}) }));
  }

  /** Casts what has been taken up with what is asked of it, where it is a spell that answers questions. */
  putQuestions(asked: Asked): void {
    const armed = this.armed();
    if (armed?.asking && mayAsk(armed.asking, asked)) this.ask({ key: armed.key, asked });
  }

  /** Has something be said with what has been taken up as it is pointed at somebody, or nothing any more. */
  sayWithIt(asked: Asked | null): void {
    this.saying.set(asked);
  }

  /** Walks the one whose turn it is to a cell, and answers whether there is a way there. */
  walkTo(cell: number): boolean {
    if (!this.turn()?.reach.cells.includes(cell)) return false;
    this.ask({ key: HAND_WALK, to: cell });
    return true;
  }

  /** Chooses how many feet off the ground whose turn it is is to be as they go, no farther up or down than they get. */
  aimAloft(feet: number): void {
    const stood = this.stood();
    if (!stood?.heights) return;
    const { least, most } = stood.heights;
    this.offering.set(null);
    this.aiming.set({ who: stood.current.mark, nth: stood.nth, up: Math.min(most, Math.max(least, feet)) });
  }

  /** Has whose turn it is go straight up or down to as high as was chosen, and answers whether they get there. */
  goAloft(): boolean {
    const turn = this.turn();
    return turn !== null && this.walkTo(turn.current.fighter.at);
  }

  /**
   * Holds a walk of the one whose turn it is to a cell to be asked about before it is done, pointing the way
   * there meanwhile.
   */
  offer(cell: number): void {
    const at = this.at();
    if (!at) return;
    this.putDown();
    this.offering.set({ who: at.who, nth: at.nth, cell });
    this.pointing.set({ who: null, cell });
  }

  /** Does the walk asked about, and answers whether there is a way there. */
  takeOffer(): boolean {
    const cell = this.offered();
    return cell !== null && this.walkTo(cell);
  }

  stand(): void {
    this.ask({ key: HAND_STAND });
  }

  /** Casts what has been taken up of the spells cast immediately after a hit, on what the hit struck. */
  castOnHit(): void {
    const armed = this.armed();
    if (armed?.struck !== undefined) this.ask({ key: armed.key, targets: [armed.struck] });
  }

  /** Lets the hit just struck go, none of the spells cast immediately after one cast on it. */
  letHitGo(): void {
    this.ask({ key: HAND_LET_HIT_GO });
  }

  /** Moves the way a spell compels the one whose turn it is to. */
  moveCompelled(): void {
    this.ask({ key: HAND_COMPELLED });
  }

  /**
   * Has the turn done with, or puts away what somebody of the party casts and does with no fight on. Called while what
   * was done last is still being shown, it has the turn done with once that has been.
   */
  end(): void {
    if (this.turn()?.isAside) this.callFor(null);
    else if (this.isDoing()) this.endsNext.set(true);
    else this.ask({ key: HAND_END });
  }

  /**
   * Lays out what somebody of the party casts and does with no fight on, by their mark, or puts it away: with a list out
   * over the rest of it, the one that was out last where nothing is said of it.
   */
  callFor(who: string | null, list?: HandList): void {
    this.putDown();
    if (list) this.leading.set(list);
    this.aside.set(who);
  }

  /** Lays out what somebody of the party does with no fight on, with something out of the pouch taken up to be used. */
  takeOut(who: string, item: string): void {
    this.callFor(who, 'items');
    const uses = this.turn()?.uses ?? [];
    const use = uses.find(({ sort, name, isReady }) => sort === 'item' && name === item && isReady);
    if (use) this.choose(use);
  }

  /**
   * Whether somebody has something of their own to cast or do with no fight on: one this seat plays, from where they are
   * (see {@link mayActAside}).
   */
  mayCast(board: Pick<AdventureBoard, 'battle'>, one: RunCast): boolean {
    return hasAsides(one.fighter, board.battle) && this.mayAct(board, one);
  }

  /** What somebody this seat plays may use of the pouch the party shares with no fight on, by the names it goes by. */
  itemsFor(board: Pick<AdventureBoard, 'battle'>, one: RunCast): ReadonlySet<string> {
    return this.mayAct(board, one) ? itemsAside(board.battle, one.fighter) : NO_ITEMS;
  }

  private mayAct({ battle }: Pick<AdventureBoard, 'battle'>, { piece, fighter }: RunCast): boolean {
    return this.adventure.mayPlay(piece) && mayActAside(battle, fighter);
  }

  /** Whether somebody may be called for with no fight on, with something of their own or of the pouch to use. */
  private mayBeCalled(board: AdventureBoard, one: RunCast): boolean {
    return this.mayCast(board, one) || this.itemsFor(board, one).size > 0;
  }

  /** Who of the party is to cast or do something with no fight on, where that one is this seat's to play. */
  private atAside(run: DungeonRun, who: string | null): HandAt | null {
    if (who === null || run.isLost) return null;
    const piece = piecesByKey(this.store.getObjects<GameCharacter>(GameCharacter)).get(who);
    if (!piece) return null;
    this.objectChange.versionOf(piece.identifier)();
    if (!this.adventure.mayPlay(piece)) return null;
    const nth = readRunTime(run.storyTime).now;
    const isAsking = askGoingOn(run) !== null;
    const { pouch } = run;
    return { run, who, nth, isAside: true, isShowing: false, isAsking, isCarried: this.isCarried(piece), pouch };
  }

  private isCarried({ sceneKey }: GameCharacter): boolean {
    const mine = PeerCursor.myCursor;
    if (!mine) return false;
    this.objectChange.versionOf(mine.identifier)();
    return mine.carrying === sceneKey;
  }

  private ask(asked: HandOrder): void {
    const at = this.at();
    if (!at || this.isBusy()) return;
    const armed = this.armed();
    const isSpoken = armed !== null && asked.key.endsWith(armed.key) && isOnlySaid(armed);
    const said = isSpoken ? this.saying() : null;
    if (isSpoken && !said && !armed.asking?.mayOmit) {
      this.snackbar.show(this.t(`feature.dungeonRun.hand.questions.${armed.asking?.says}First`));
      return;
    }
    const spoken = said ? { asked: said } : {};
    const isAtAnybody = this.isAtAnybody() && asked.key === armed?.key;
    const aloft = asked.to === undefined ? null : this.aloft();
    const order: HandOrder = {
      ...asked,
      ...spoken,
      ...(aloft === null ? {} : { aloft }),
      ...(isAtAnybody ? { whoever: true } : {}),
    };
    this.putDown();
    this.stopWaiting();
    this.asked.set({ who: at.who, nth: at.nth });
    this.askedTimer = setTimeout(() => this.giveUp(), HEARD_MS);
    if (at.isAside) this.adventure.askToCast(at.who, order);
    else callHandOrder({ run: at.run.identifier, who: at.who, nth: at.nth, ...order }, seatToAsk(at.run));
  }

  /** Says that nothing came of what was asked for, unless something has. */
  private giveUp(): void {
    this.askedTimer = null;
    const at = this.at();
    const asked = this.asked();
    this.asked.set(null);
    if (at && !at.isAsking && asked?.who === at.who && asked.nth === at.nth) {
      this.snackbar.show(this.t('feature.dungeonRun.hand.unheard'));
    }
  }

  private stopWaiting(): void {
    if (this.askedTimer !== null) clearTimeout(this.askedTimer);
    this.askedTimer = null;
  }

  /** Those something that helps several at once is first meant for: whoever it does the most for, as many as it takes. */
  private likeliest({ key, asks, most, alone }: HandUse): string[] {
    const turn = this.turn();
    if (!turn || asks !== 'ally' || (most < 2 && !alone)) return [];
    return prospectsOf(turn.battle, turn.current.fighter, key, turn.comes)
      .filter(({ feet }) => feet === 0)
      .sort((a, b) => b.amount - a.amount)
      .slice(0, most)
      .map(({ who }) => who);
  }

  /**
   * What somebody of the party casts and does of its own with no fight on, from where they stand: the foes they know of
   * are there to be caught by it, and anybody else is none this reader is told of.
   */
  private readAside(board: AdventureBoard, current: RunCast, nth: number): HandTurn {
    const fighters = board.battle.fighters.filter(
      (one) => one.side === current.fighter.side || this.boards.isKnown(board, one.id)
    );
    const [battle, fighter] = atLeisure({ ...board.battle, fighters }, current.fighter);
    return {
      board,
      battle,
      current: { ...current, fighter },
      nth,
      isAside: true,
      casters: board.cast.filter((one) => !one.band && this.mayBeCalled(board, one)),
      uses: asideUsesOf(battle, fighter),
      poises: [],
      reach: { cells: [], feetTo: () => 0, wayTo: () => [], isDaring: () => false, upAt: () => undefined },
      comes: this.shownOf(board, handReach(battle, fighter)),
      feet: 0,
      heights: null,
      mayStand: false,
      compelled: null,
    };
  }

  /** Of some ground to walk to, what this reader is shown. */
  private shownOf({ grid }: AdventureBoard, reach: HandReach): HandReach {
    return { ...reach, cells: reach.cells.filter((cell) => this.vision.isCellShown(grid, cell)) };
  }

  private read({ run, who, nth, isAside }: HandAt): HandTurn | null {
    const board = this.boards.read(run);
    const current = board?.cast.find(({ mark }) => mark === who);
    if (!board || !current) return null;
    for (const { piece } of board.cast) this.objectChange.versionOf(piece.identifier)();
    if (isAside) return this.mayBeCalled(board, current) ? this.readAside(board, current, nth) : null;
    const body = bodyOf(board.battle, current.fighter);
    const fighter = body ?? current.fighter;
    const isHero = current.band === null;
    const isTold = (one: Fighter): boolean =>
      one.side === fighter.side || !isHero || this.boards.isKnown(board, one.id);
    const { fighters, about = [] } = board.battle;
    const toStrike = isHero ? about.map((one) => ({ ...one, reacted: true, snapped: Infinity })) : [];
    const battle: Battle = {
      ...board.battle,
      fighters: [...fighters, ...toStrike].filter(isTold),
      about: isHero ? [] : about,
      turn: body ? body.id : board.battle.turn,
    };
    const reach = this.shownOf(board, handReach(battle, fighter));
    const compelled = compelledWay(battle, fighter);
    return {
      board,
      battle,
      current: { ...current, fighter },
      nth,
      isAside: false,
      casters: [],
      uses: handUsesOf(battle, fighter),
      poises: poisesOf(battle, fighter),
      reach,
      comes: reach,
      feet: feetLeft(battle, fighter),
      heights: handHeights(battle, fighter),
      mayStand: mayStand(battle, fighter),
      compelled: compelled ? { spell: compelled.on.name, way: compassOf(compelled.heading) } : null,
    };
  }
}

/**
 * Whom what takes some in is cast on, as picked out by hand so far, and as its caster would pick for itself where
 * nobody is (see {@link HandPicks}); null where its caster picks nobody.
 */
export function picksOver({ caught, pick }: Taken, { on, refused }: PicksToggled): HandPicks | null {
  if (!pick) return null;
  const ones = caught.flatMap(({ who, isFriend, isPicked, isBeyond }) =>
    isPicked === undefined ? [] : [{ who, isFriend, isOn: on.get(who) ?? isPicked, ...(isBeyond ? { isBeyond } : {}) }]
  );
  const count = ones.filter(({ isOn }) => isOn).length;
  const picked = pick.by === 'choose' ? count : ones.length - count;
  const most = pick.most ?? null;
  return {
    by: pick.by,
    most,
    ones,
    on: count,
    isFull: most !== null && picked >= most,
    isReady: pick.by === 'spare' || count > 0,
    refused,
  };
}

/**
 * What is picked by hand once one more of whom an area catches is put on or off it, unless that would pick one more
 * than may be, which is refused and counted (see `HandPicks.refused`).
 */
export function toggledOver(picks: HandPicks, toggled: PicksToggled, who: string): PicksToggled {
  const one = picks.ones.find((each) => each.who === who);
  if (!one) return toggled;
  if (picks.isFull && (picks.by === 'choose') !== one.isOn) return { ...toggled, refused: picks.refused + 1 };
  return { on: new Map(toggled.on).set(who, !one.isOn), refused: picks.refused };
}

/** Those picked of whom an area catches: those it is cast on, or those spared it. */
function pickedOf({ by, ones }: HandPicks): Pick<HandOrder, 'targets' | 'spared'> {
  const whoAre = (isOn: boolean): string[] => ones.filter((one) => one.isOn === isOn).map(({ who }) => who);
  return by === 'choose' ? { targets: whoAre(true) } : { spared: whoAre(false) };
}

/** Where what is carried off as chosen is asked to be put: the cell, the weapon, and how high whoever is put is lifted. */
function carriedTo({ cell, item, isLifted, lift }: HandCarry): Pick<HandOrder, 'at' | 'item' | 'up'> {
  if (cell === null) return {};
  return { at: cell, ...(item ? { item } : {}), ...(isLifted ? { up: lift } : {}) };
}

/** Whether something is done with nothing but words said with it, being asked none of what it knows how to answer. */
function isOnlySaid(use: HandUse | null): boolean {
  return use?.asking?.says !== undefined;
}

/** Whether something that is pointed at nothing may be done more ways than one, or out of more than one level of slot. */
function isOneOfSeveral(uses: readonly HandUse[], use: HandUse): boolean {
  return uses.some(
    ({ key, sort, name, as, from, asks, isReady }) =>
      key !== use.key &&
      isReady &&
      asks === 'nothing' &&
      sort === use.sort &&
      name === use.name &&
      as === use.as &&
      from === use.from
  );
}
