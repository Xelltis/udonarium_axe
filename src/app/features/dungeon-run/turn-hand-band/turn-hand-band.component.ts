import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { type HandTurn, HandTurnService, isSamePoint, NOWHERE } from '@axe/application/adventure/hand-turn.service';
import { RollShowService } from '@axe/application/adventure/roll-show.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { type TurnAim, type TurnAiming, TurnAimService } from '@axe/application/turn/turn-aim.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { initialOf } from '@axe/domain/character/piece-gauge';
import { FEET_A_CELL } from '@axe/domain/rules5e/battle-ground';
import { shotsFor } from '@axe/domain/rules5e/blows';
import type { HandUse, Prospect } from '@axe/domain/rules5e/hand';
import {
  DeedPeekComponent,
  type PeekPlace,
  peekPlaceFor,
} from '@axe/features/dungeon-run/deed-tile/deed-peek.component';
import { deedPicture } from '@axe/features/dungeon-run/deed-tile/deed-picture';
import { DeedTileComponent } from '@axe/features/dungeon-run/deed-tile/deed-tile.component';
import { HandMarksService } from '@axe/features/dungeon-run/hand-marks.service';
import { HandPressService, type HandSpot } from '@axe/features/dungeon-run/hand-press.service';
import {
  type HandSpread,
  type HandTile,
  NOTHING_SPREAD,
  type SayOfHand,
  slotName,
  type SpellTile,
  spreadOf,
  toldOfTile,
} from '@axe/features/dungeon-run/turn-hand-band/hand-tiles';
import { WayTipComponent } from '@axe/features/dungeon-run/way-tip/way-tip.component';
import { FacePictureDirective } from '@axe/ui/directives/face-picture.directive';
import { FadedEndsDirective } from '@axe/ui/directives/faded-ends.directive';
import { FootBandDirective } from '@axe/ui/directives/foot-band.directive';
import { TableToolDirective } from '@axe/ui/directives/table-tool.directive';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { Z_TABLE_BANDS } from '@axe/ui/z-layers';
import { TranslocoModule } from '@jsverse/transloco';

/** The lists there are besides what stands in the row, in the order they are opened from there. */
const HAND_LISTS = ['spells', 'items'] as const;
type HandList = (typeof HAND_LISTS)[number];

/** What opens a list. */
interface ListTile {
  readonly what: HandList;
  readonly name: string;
  readonly picture: string;
  /** Whether there is anything in it that can be done. */
  readonly isReady: boolean;
  /** Whether what has been taken up came out of it. */
  readonly isArmed: boolean;
}

/** The tile being told of, or the one there is to choose, and where that stands. */
interface Peeked {
  readonly key: string;
  readonly place: PeekPlace;
}

/** Somebody what has been taken up may be turned on, and what that is likely to come to. */
interface TargetChip {
  readonly who: string;
  /** The identifier of their piece. */
  readonly piece: string;
  readonly name: string;
  readonly cells: number;
  readonly aim: TurnAim;
}

/** What is told beside the pointer of what it points at. */
interface HandTip {
  readonly spot: HandSpot;
  readonly title: string;
  readonly lines: readonly string[];
  readonly isDaring: boolean;
  /** Whether it asks whether to walk where the piece was put down, with buttons for either. */
  readonly isAsking: boolean;
}

/**
 * What a hand plays a turn from, drawn over the foot of the table with nothing behind it: who is up, what is
 * left to walk, a picture for everything there is to do, and the ending of the turn. What has been taken up
 * stands out in the row, with what there is to do next over it.
 *
 * Whom it is turned on is chosen among the faces of the turn order or on the table. Only those who have no
 * face there, being in no fight yet or the turn order being put away, are laid out here to be chosen.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'turn-hand-band',
  templateUrl: './turn-hand-band.component.html',
  host: { class: 'contents' },
  imports: [
    NgTemplateOutlet,
    FootBandDirective,
    DeedPeekComponent,
    DeedTileComponent,
    FacePictureDirective,
    FadedEndsDirective,
    TableToolDirective,
    SafePipe,
    TranslocoModule,
    WayTipComponent,
  ],
  providers: [HandMarksService, HandPressService],
})
export class TurnHandBandComponent {
  protected readonly hand = inject(HandTurnService);
  private readonly rolls = inject(RollShowService);
  private readonly adventure = inject(AdventureRunService);
  private readonly aims = inject(TurnAimService);
  private readonly press = inject(HandPressService);
  private readonly dock = inject(PanelDockService);
  private readonly t = inject(TRANSLATE_FN);

  protected readonly zIndex = Z_TABLE_BANDS;
  protected readonly endPicture = deedPicture('end');
  protected readonly scrollPicture = deedPicture('scroll');
  protected readonly turn = this.hand.laidOut;
  protected readonly armed = this.hand.armed;
  /** Whether it makes way for the dice of what was asked for, which fall where it stands. */
  protected readonly givesWay = computed(() => this.hand.isBusy() && this.rolls.show() !== null);
  private readonly say: SayOfHand = (key, params = {}) => this.t(`feature.dungeonRun.hand.${key}`, params);

  /** Everything there is to do in the turn, as it is drawn. */
  protected readonly spread = computed<HandSpread>(() => {
    const turn = this.turn();
    return turn ? spreadOf(turn, this.say) : NOTHING_SPREAD;
  });
  private readonly spells = computed(() => this.spread().spells.flatMap(({ tiles }) => tiles));
  /** The list that is out over the rest: the spells, or what the party carries. */
  protected readonly listing = signal<HandList | null>(null);
  /** What opens a list, which shows in its place what has been taken up out of it. */
  protected readonly lists = computed<readonly ListTile[]>(() => {
    const tiles = { spells: this.spells(), items: this.spread().items };
    return HAND_LISTS.filter((what) => tiles[what].length > 0).map((what): ListTile => {
      const armedTile = tiles[what].find((tile) => this.isArmed(tile));
      return {
        what,
        name: armedTile?.name ?? this.say(what),
        picture: armedTile?.picture ?? deedPicture(what),
        isReady: tiles[what].some(({ isReady }) => isReady),
        isArmed: armedTile !== undefined,
      };
    });
  });

  protected readonly cellsLeft = computed(() => cellsOf(this.turn()?.feet ?? 0));
  /** The cells it may walk in a turn, each of them to be walked yet or not: more than that where it dashed. */
  protected readonly steps = computed<readonly boolean[]>(() => {
    const left = this.cellsLeft();
    const whole = cellsOf(this.turn()?.current.fighter.creature.speed.walk ?? 0);
    return Array.from({ length: Math.max(left, whole) }, (_, at) => at < left);
  });

  /** What a turn has to spend besides its feet, and whether it still has it. */
  protected readonly tokens = computed(() => {
    const spent = this.turn()?.current.fighter.spent;
    return (['action', 'bonus'] as const).map((key) => {
      const isReady = spent?.[key] !== true;
      const name = this.say(key);
      return { key, name, isReady, said: this.say(isReady ? 'ready' : 'spent', { what: name }) };
    });
  });
  /** Whether there is nothing left to do but to be done. */
  protected readonly isDone = computed(() => {
    const turn = this.turn();
    return turn !== null && turn.uses.every(({ isReady }) => !isReady);
  });

  /** Who is up, as the one whose turn it is stands at the head of the band. */
  protected readonly face = computed(() => {
    const piece = this.turn()?.current.piece;
    return piece ? { name: piece.name, image: piece.imageFile.url, initial: initialOf(piece.name) } : null;
  });

  protected readonly armedName = computed(() => {
    const turn = this.turn();
    const armed = this.armed();
    if (!turn || !armed) return '';
    const { words } = turn.board;
    return armed.sort === 'spell' ? words.spell(armed.name) : words.action(armed.name);
  });

  /**
   * The levels what has been taken up may be cast at, where there is more than the one, or where the one
   * is not the level it is written at.
   */
  protected readonly armedLevels = computed<readonly HandUse[]>(() => {
    const spell = this.spells().find((tile) => this.isArmed(tile));
    if (!spell) return [];
    const way = this.armed()?.way;
    const ready = spell.ways.filter((one) => one.isReady && one.way === way);
    return ready.length > 1 || (ready[0]?.slot ?? spell.level) !== spell.level ? ready : [];
  });

  /** The ways what has been taken up may be cast, at the level it is to be cast at, where there are several. */
  protected readonly armedWays = computed<readonly HandUse[]>(() => {
    const spell = this.spells().find((tile) => this.isArmed(tile));
    const armed = this.armed();
    if (!spell || !armed) return [];
    return spell.ways.filter((one) => one.isReady && one.slot === armed.slot && one.way !== undefined);
  });

  /** What the ways of what has been taken up are a choice of, which the first of them tells. */
  protected readonly wayHead = computed(() => this.say(`wayHeads.${this.armedWays()[0]?.way ?? ''}`));

  /** Those it may be turned on, the nearest first, and after them those only reached by drawing a blow. */
  protected readonly targets = computed<readonly TargetChip[]>(() =>
    this.hand
      .prospects()
      .map((prospect) => ({
        who: prospect.who,
        piece: this.pieceOf(prospect.who)?.identifier ?? '',
        name: this.nameOfPiece(prospect.who),
        cells: cellsOf(prospect.feet),
        aim: this.aimOf(prospect),
      }))
      .sort((a, b) => Number(a.aim.isDaring) - Number(b.aim.isDaring) || a.cells - b.cells)
  );

  /** Those of them who have no face in the turn order to be chosen by. */
  protected readonly faceless = computed(() => {
    const faces = this.aims.faces();
    return this.targets().filter(({ piece }) => !faces.has(piece));
  });

  /** Whom what is put at a place would take in as it is pointed now, in a line, or null for nowhere. */
  protected readonly caught = computed<{ readonly said: string; readonly isOfFriends: boolean } | null>(() => {
    const taken = this.hand.taken();
    if (!taken) return null;
    const friends = taken.caught.filter(({ isFriend }) => isFriend).length;
    const foes = taken.caught.length - friends;
    const key = friends > 0 ? 'caught' : foes > 0 ? 'caughtFoes' : 'caughtNone';
    return { said: this.say(key, { foes, friends }), isOfFriends: friends > 0 };
  });

  /** The one pressed once, on whom what has been taken up is turned at the next press. */
  protected readonly pressed = computed(() => {
    const { who } = this.press.pressed();
    return this.targets().find((one) => one.who === who) ?? null;
  });

  /** What there is to do next with what has been taken up. */
  protected readonly hint = computed(() => {
    if (!isSamePoint(this.press.pressed(), NOWHERE)) return 'feature.dungeonRun.hand.again';
    const asks = this.armed()?.asks;
    const hints = {
      place: 'choosePlace',
      around: 'choosePlace',
      ally: 'chooseAlly',
      foe: 'chooseWhom',
      anyone: 'chooseWhom',
      nothing: '',
    };
    const isAlone = (asks === 'foe' || asks === 'ally' || asks === 'anyone') && this.targets().length < 1;
    return `feature.dungeonRun.hand.${isAlone ? 'nobody' : hints[asks ?? 'nothing']}`;
  });

  /**
   * What is told beside the pointer. A finger on somebody has none: it would cover what little of the table
   * a phone shows, and says no more than the band does, where they are lit up.
   */
  protected readonly tip = computed<HandTip | null>(() => {
    const spot = this.press.spot();
    const turn = this.turn();
    if (!spot || !turn) return null;
    const offered = this.hand.offered();
    if (offered !== null) return { ...this.walkTip(spot, turn, offered), isAsking: true };
    const { who, cell } = this.hand.pointed();
    const prospect = this.hand.prospects().find((one) => one.who === who);
    if (prospect) {
      if (spot.isFinger) return null;
      const lines = [this.oddsOf(prospect)];
      if (prospect.feet > 0) lines.push(this.say('walks', { cells: cellsOf(prospect.feet) }));
      return { spot, title: this.nameOfPiece(prospect.who), lines, isDaring: prospect.isDaring, isAsking: false };
    }
    const caught = this.caught();
    if (caught) return { spot, title: this.armedName(), lines: [caught.said], isDaring: false, isAsking: false };
    if (this.armed() || cell === null || cell === turn.current.fighter.at) return null;
    if (turn.reach.cells.includes(cell)) return { ...this.walkTip(spot, turn, cell), isAsking: false };
    if (!this.press.isCarrying()) return null;
    const lines = [this.t('feature.dungeonRun.carry.goesBack')];
    return { spot, title: this.t('feature.dungeonRun.carry.tooFar'), lines, isDaring: false, isAsking: false };
  });

  /** Walks the way asked about, where the piece was put down. */
  protected takeOffer(): void {
    this.hand.takeOffer();
  }

  /** Drops the walk asked about, the piece staying where it stood. */
  protected dropOffer(): void {
    this.hand.putDown();
  }

  private readonly peeked = signal<Peeked | null>(null);
  /** The tile pointed at, or the one there is to choose, with what is told of it. */
  protected readonly peek = computed(() => {
    const peeked = this.peeked();
    const turn = this.turn();
    if (!peeked || !turn) return null;
    const { key: at, place } = peeked;
    const { own, items, plain } = this.spread();
    const target = this.targets().find(({ who }) => `target-${who}` === at);
    if (target) return { place, name: target.name, lines: target.aim.told };
    const tile = [...own, ...items, ...plain, ...this.spells()].find(({ key }) => key === at);
    return tile ? { place, name: tile.name, lines: toldOfTile(turn, tile, this.say) } : null;
  });

  /** The same for the faces of the turn order, while what has been taken up waits for whom to be turned on. */
  private readonly aiming = computed<TurnAiming | null>(() => {
    const turn = this.turn();
    if (!turn || !this.armed() || this.hand.isBusy()) return null;
    const marks = new Map(turn.board.cast.map(({ mark, piece }) => [piece.identifier, mark]));
    const at = (identifier: string | null) => (identifier === null ? null : (marks.get(identifier) ?? null));
    return {
      targets: new Map(this.targets().map(({ piece, aim }) => [piece, aim])),
      press: (identifier) => this.press.press({ who: at(identifier), cell: null }, false),
      point: (identifier) => this.point(at(identifier)),
    };
  });

  /** Whose turn it is and what has been taken up in it, as one word that changes as either does. */
  private readonly atHand = computed(
    () => `${this.turn()?.current.mark}/${this.armed()?.key ?? ''}/${this.hand.isBusy()}`
  );

  constructor() {
    inject(HandMarksService);
    effect(() => this.aims.set(this.aiming()));
    inject(DestroyRef).onDestroy(() => this.aims.set(null));
    effect(() => {
      this.atHand();
      untracked(() => this.putAway());
    });
  }

  /** Takes up what a tile is of, or has the one whose turn it is get up; what cannot be done is left alone. */
  protected pressTile({ use }: HandTile, event: Event): void {
    event.stopPropagation();
    this.peeked.set(null);
    if (use) this.hand.choose(use);
    else this.hand.stand();
  }

  protected castAt(level: HandUse, event: Event): void {
    event.stopPropagation();
    if (level.key !== this.armed()?.key) this.hand.choose(level);
  }

  protected openList({ what, isReady }: ListTile, event: Event): void {
    event.stopPropagation();
    if (isReady) this.listing.update((now) => (now === what ? null : what));
  }

  /** Whether what a tile is of is what has been taken up, at whatever level it is to be cast. */
  protected isArmed(tile: HandTile): boolean {
    const key = this.armed()?.key;
    if (key === undefined) return false;
    return 'ways' in tile ? (tile as SpellTile).ways.some((way) => way.key === key) : tile.use?.key === key;
  }

  /** What a tile is called by whoever hears the screen read. */
  protected labelOf({ name, isBonus, count, note }: HandTile): string {
    const more = [isBonus ? this.say('bonus') : '', count === null ? '' : this.say('uses', { count }), note];
    return [name, ...more].filter((one) => one !== '').join(' ');
  }

  /** Tells of what a pointer has come over, or the keys have come to. */
  protected tellOf(key: string, event: PointerEvent | FocusEvent): void {
    const place = peekPlaceFor(event, this.dock.tableRange());
    if (place) this.peeked.set({ key, place });
  }

  protected onOverTarget(who: string, event: PointerEvent): void {
    this.point(who);
    this.tellOf(`target-${who}`, event);
  }

  protected leaveTarget(): void {
    this.point(null);
    this.leave();
  }

  protected pressTarget(who: string, event: Event): void {
    event.stopPropagation();
    this.leave();
    this.press.press({ who, cell: null }, false);
  }

  protected slotNameOf(use: HandUse): string {
    return slotName(use, this.say);
  }

  protected wayNameOf({ way }: HandUse): string {
    return this.say(`way.${way}`);
  }

  protected point(who: string | null): void {
    this.hand.point(who === null ? NOWHERE : { who, cell: null });
  }

  protected share(event: Event): void {
    event.stopPropagation();
    this.hand.shareOut(!this.hand.isPicking());
  }

  protected doPicked(event: Event): void {
    event.stopPropagation();
    this.hand.turnOnPicked();
  }

  protected doHere(event: Event): void {
    event.stopPropagation();
    const at = this.armed()?.asks === 'around' ? this.turn()?.current.fighter.at : this.hand.pointed().cell;
    if (at !== undefined && at !== null) this.hand.turnOnCell(at);
  }

  protected putDown(event: Event): void {
    event.stopPropagation();
    this.hand.putDown();
  }

  protected end(event: Event): void {
    event.stopPropagation();
    this.hand.end();
  }

  protected goByItself(event: Event): void {
    event.stopPropagation();
    const piece = this.turn()?.current.piece;
    if (piece) this.adventure.setActsByItself(piece, true);
  }

  protected putAway(): void {
    this.peeked.set(null);
    this.listing.set(null);
  }

  protected leave(): void {
    this.peeked.set(null);
  }

  private pieceOf(mark: string): GameCharacter | undefined {
    return this.turn()?.board.cast.find((one) => one.mark === mark)?.piece;
  }

  /** What is told of a walk to a cell: how far it goes, what it leaves, and whether it draws a blow. */
  private walkTip(spot: HandSpot, turn: HandTurn, cell: number): Omit<HandTip, 'isAsking'> {
    const feet = turn.reach.feetTo(cell);
    return {
      spot,
      title: this.say('walks', { cells: cellsOf(feet) }),
      lines: [this.say('stays', { cells: cellsOf(turn.feet - feet) })],
      isDaring: turn.reach.isDaring(cell),
    };
  }

  private nameOfPiece(mark: string): string {
    return this.pieceOf(mark)?.name ?? '';
  }

  /** What a use is likely to come to against somebody, for the face it has in the turn order. */
  private aimOf(prospect: Prospect): TurnAim {
    const { is, chance, amount, feet, isDaring } = prospect;
    const shorts = {
      hit: `${Math.round(chance * 100)}%`,
      fails: `${Math.round(chance * 100)}%`,
      sure: this.say('sureShort'),
      heals: `+${Math.round(amount)}`,
      helps: '',
    };
    const told = [this.oddsOf(prospect)];
    if (feet > 0) told.push(this.say('walks', { cells: cellsOf(feet) }));
    if (isDaring) told.push(this.say('daring'));
    const isPicked = this.hand.picked().includes(prospect.who);
    return { short: shorts[is], told: told.filter((line) => line !== ''), isDaring, isPicked };
  }

  /** What a use is likely to come to against somebody, in a line. */
  private oddsOf({ who, is, chance, amount, times: whole }: Prospect): string {
    const picked = this.hand.isPicking() ? this.hand.picked() : [who];
    const times = picked.includes(who) ? shotsFor(whole, picked.length, picked.indexOf(who)) : 1;
    const average = this.say(times > 1 ? 'averageTimes' : 'average', { amount: Math.round(amount), times });
    const harm = amount > 0 ? [average] : [];
    const percent = Math.round(chance * 100);
    switch (is) {
      case 'hit':
      case 'fails':
        return [this.say(is, { percent }), ...harm].join('・');
      case 'sure':
        return [this.say('sure'), ...harm].join('・');
      case 'heals':
        return this.say('heals', { amount: Math.round(amount) });
      case 'helps':
        return '';
    }
  }
}

function cellsOf(feet: number): number {
  return Math.floor(feet / FEET_A_CELL);
}
