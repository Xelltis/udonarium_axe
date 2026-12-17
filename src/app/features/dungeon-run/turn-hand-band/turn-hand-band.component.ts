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
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { type TurnAim, type TurnAiming, TurnAimService } from '@axe/application/turn/turn-aim.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { FEET_A_CELL } from '@axe/domain/rules5e/battle-ground';
import { shotsFor } from '@axe/domain/rules5e/blows';
import type { HandUse, Prospect } from '@axe/domain/rules5e/hand';
import { HandMarksService } from '@axe/features/dungeon-run/hand-marks.service';
import { HandPressService, type HandSpot } from '@axe/features/dungeon-run/hand-press.service';
import { ClearBandDirective } from '@axe/ui/directives/clear-band.directive';
import { TableToolDirective } from '@axe/ui/directives/table-tool.directive';
import { Z_TABLE_BANDS } from '@axe/ui/z-layers';
import { TranslocoModule } from '@jsverse/transloco';

/** Something to take up, under the name it goes by on the screen. */
interface UseChip {
  readonly use: HandUse;
  readonly name: string;
}

/** A spell with the levels it may be cast at, each a thing to take up. */
interface SpellChip {
  readonly key: string;
  readonly name: string;
  readonly isBonus: boolean;
  readonly isReady: boolean;
  readonly levels: readonly HandUse[];
}

/** Somebody what has been taken up may be turned on, and what that is likely to come to. */
interface TargetChip {
  readonly who: string;
  readonly name: string;
  readonly odds: string;
  readonly cells: number;
  readonly isDaring: boolean;
}

/** What is told beside the pointer of what it points at. */
interface HandTip {
  readonly spot: HandSpot;
  readonly title: string;
  readonly lines: readonly string[];
  readonly isDaring: boolean;
}

/** Enough room for a tip beside the pointer, in pixels, for it to keep to the table's part of the screen. */
const TIP_WIDTH_PX = 232;
const TIP_HEIGHT_PX = 124;
/** The least between a tip and the edge of that, in pixels. */
const TIP_GAP_PX = 8;

/**
 * The band a hand plays a turn from: what is left to walk, what there is to do, and whatever has been taken
 * up with those it may be turned on and what that would come to. What is chosen here may be pointed at here
 * as well as on the table, so that a blow is two presses on any screen.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'turn-hand-band',
  templateUrl: './turn-hand-band.component.html',
  host: { class: 'contents' },
  imports: [NgTemplateOutlet, ClearBandDirective, TableToolDirective, TranslocoModule],
  providers: [HandMarksService, HandPressService],
})
export class TurnHandBandComponent {
  protected readonly hand = inject(HandTurnService);
  private readonly adventure = inject(AdventureRunService);
  private readonly press = inject(HandPressService);
  private readonly dock = inject(PanelDockService);
  private readonly t = inject(TRANSLATE_FN);

  protected readonly zIndex = Z_TABLE_BANDS;
  /** How a button looks while it is chosen, and while it is not. */
  protected readonly on = 'bg-ui-accent-solid border-transparent text-white';
  protected readonly off = 'border-ui-border-panel text-ui-text hover:bg-ui-hover bg-transparent';
  protected readonly turn = this.hand.laidOut;
  protected readonly armed = this.hand.armed;
  /**
   * What is laid out to choose from in place of everything else: the spells, what the party carries, or on a
   * narrow screen what anybody may do, which a wide one has room for beside the rest.
   */
  protected readonly listing = signal<'spells' | 'items' | 'plain' | null>(null);

  protected readonly cellsLeft = computed(() => cellsOf(this.turn()?.feet ?? 0));
  /** How much of what it may walk in a turn is left, as a share of it. */
  protected readonly shareLeft = computed(() => {
    const turn = this.turn();
    const speed = turn?.current.fighter.creature.speed.walk ?? 0;
    return turn && speed > 0 ? Math.min(1, turn.feet / speed) : 0;
  });

  /** What a turn has to spend besides its feet, and whether it still has it. */
  protected readonly tokens = computed(() => {
    const spent = this.turn()?.current.fighter.spent;
    return (['action', 'bonus'] as const).map((key) => {
      const isReady = spent?.[key] !== true;
      const name = this.said(key);
      return { key, name, isReady, said: this.said(isReady ? 'ready' : 'spent', { what: name }) };
    });
  });
  /** Whether there is nothing left to do but to be done. */
  protected readonly isDone = computed(() => {
    const turn = this.turn();
    return turn !== null && turn.uses.every(({ isReady }) => !isReady);
  });

  protected readonly deeds = computed(() => this.chips(({ sort }) => sort === 'blow' || sort === 'deed'));
  protected readonly plain = computed(() => this.chips(({ sort }) => sort === 'plain'));
  protected readonly items = computed(() => this.chips(({ sort }) => sort === 'item'));
  protected readonly hasItemReady = computed(() => this.items().some(({ use }) => use.isReady));

  protected readonly spells = computed<readonly SpellChip[]>(() => {
    const turn = this.turn();
    if (!turn) return [];
    const levels = new Map<string, HandUse[]>();
    for (const use of turn.uses) {
      if (use.sort !== 'spell') continue;
      const key = `${use.as}/${use.name}`;
      levels.set(key, [...(levels.get(key) ?? []), use]);
    }
    return [...levels].map(([key, uses]) => ({
      key,
      name: turn.board.words.spell(uses[0].name),
      isBonus: uses[0].as === 'bonus',
      isReady: uses.some(({ isReady }) => isReady),
      levels: uses,
    }));
  });

  protected readonly hasSpellReady = computed(() => this.spells().some(({ isReady }) => isReady));

  protected readonly armedName = computed(() => {
    const turn = this.turn();
    const armed = this.armed();
    return turn && armed ? nameOf(turn, armed) : '';
  });

  /** The levels what has been taken up may be cast at, where there is more than the one. */
  protected readonly armedLevels = computed<readonly HandUse[]>(() => {
    const armed = this.armed();
    if (armed?.sort !== 'spell') return [];
    const levels = this.spells().find(({ key }) => key === `${armed.as}/${armed.name}`)?.levels ?? [];
    const ready = levels.filter(({ isReady }) => isReady);
    return ready.length > 1 ? ready : [];
  });

  /** Those it may be turned on, the nearest first, and after them those only reached by drawing a blow. */
  protected readonly targets = computed<readonly TargetChip[]>(() =>
    this.hand
      .prospects()
      .map((prospect) => ({
        who: prospect.who,
        name: this.nameOfPiece(prospect.who),
        odds: this.oddsOf(prospect),
        cells: cellsOf(prospect.feet),
        isDaring: prospect.isDaring,
      }))
      .sort((a, b) => Number(a.isDaring) - Number(b.isDaring) || a.cells - b.cells)
  );

  /** Whom what is put at a place would take in as it is pointed now, in a line, or null for nowhere. */
  protected readonly caught = computed<{ readonly said: string; readonly isOfFriends: boolean } | null>(() => {
    const taken = this.hand.taken();
    if (!taken) return null;
    const friends = taken.caught.filter(({ isFriend }) => isFriend).length;
    const foes = taken.caught.length - friends;
    const key = friends > 0 ? 'caught' : foes > 0 ? 'caughtFoes' : 'caughtNone';
    return { said: this.said(key, { foes, friends }), isOfFriends: friends > 0 };
  });

  /** What there is to do next with what has been taken up. */
  protected readonly hint = computed(() => {
    const pressed = this.press.pressed();
    if (!isSamePoint(pressed, NOWHERE)) {
      const isDaring = this.targets().some((one) => one.who === pressed.who && one.isDaring);
      return `feature.dungeonRun.hand.${isDaring ? 'againDaring' : 'again'}`;
    }
    const asks = this.armed()?.asks;
    const hints = { place: 'choosePlace', around: 'choosePlace', ally: 'chooseAlly', foe: 'chooseWhom', nothing: '' };
    const isAlone = (asks === 'foe' || asks === 'ally') && this.targets().length < 1;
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
    const { who, cell } = this.hand.pointed();
    const prospect = this.hand.prospects().find((one) => one.who === who);
    if (prospect) {
      if (spot.isFinger) return null;
      const lines = [this.oddsOf(prospect)];
      if (prospect.feet > 0) lines.push(this.said('walks', { cells: cellsOf(prospect.feet) }));
      return { spot, title: this.nameOfPiece(prospect.who), lines, isDaring: prospect.isDaring };
    }
    const caught = this.caught();
    if (caught) return { spot, title: this.armedName(), lines: [caught.said], isDaring: false };
    if (this.armed() || cell === null || !turn.reach.cells.includes(cell)) return null;
    const feet = turn.reach.feetTo(cell);
    return {
      spot,
      title: this.said('walks', { cells: cellsOf(feet) }),
      lines: [this.said('stays', { cells: cellsOf(turn.feet - feet) })],
      isDaring: turn.reach.isDaring(cell),
    };
  });

  /** Where the tip stands: beside a pointer, and clear over a finger, as far as the table's part of the screen has room. */
  protected readonly tipPlace = computed(() => {
    const spot = this.tip()?.spot;
    if (!spot) return null;
    const left = spot.isFinger ? spot.x - TIP_WIDTH_PX / 2 : spot.x + 18;
    const top = spot.isFinger ? spot.y - TIP_HEIGHT_PX - 44 : spot.y + 18;
    const range = this.dock.tableRange();
    return {
      left: Math.max(range.left + TIP_GAP_PX, Math.min(left, range.right - TIP_WIDTH_PX - TIP_GAP_PX)),
      top: Math.max(range.top + TIP_GAP_PX, Math.min(top, range.bottom - TIP_HEIGHT_PX - TIP_GAP_PX)),
    };
  });

  /** The same for the faces of the turn order, while what has been taken up waits for whom to be turned on. */
  private readonly aiming = computed<TurnAiming | null>(() => {
    const turn = this.turn();
    if (!turn || !this.armed() || this.hand.isBusy()) return null;
    const pieces = new Map(turn.board.cast.map(({ mark, piece }) => [mark, piece.identifier]));
    const marks = new Map([...pieces].map(([mark, identifier]) => [identifier, mark]));
    const targets = new Map<string, TurnAim>();
    for (const prospect of this.hand.prospects()) {
      const identifier = pieces.get(prospect.who);
      if (identifier) targets.set(identifier, this.aimOf(prospect));
    }
    const at = (identifier: string | null) => (identifier === null ? null : (marks.get(identifier) ?? null));
    return {
      targets,
      press: (identifier) => this.press.press({ who: at(identifier), cell: null }, false),
      point: (identifier) => this.point(at(identifier)),
    };
  });

  constructor() {
    inject(HandMarksService);
    const aims = inject(TurnAimService);
    effect(() => aims.set(this.aiming()));
    inject(DestroyRef).onDestroy(() => aims.set(null));
    effect(() => {
      const isOthers = this.turn() === null || this.armed() !== null || this.hand.isBusy();
      if (isOthers) untracked(() => this.listing.set(null));
    });
  }

  protected choose(use: HandUse, event: Event): void {
    event.stopPropagation();
    this.hand.choose(use);
  }

  protected list(what: 'spells' | 'items' | 'plain', event: Event): void {
    event.stopPropagation();
    this.listing.update((now) => (now === what ? null : what));
  }

  protected pressTarget(who: string, event: Event): void {
    event.stopPropagation();
    this.press.press({ who, cell: null }, false);
  }

  /** The level a spell is cast at, or that it takes no slot. */
  protected slotName({ slot }: HandUse): string {
    return slot ? this.said('slot', { level: slot }) : this.said('noSlot');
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

  protected stand(event: Event): void {
    event.stopPropagation();
    this.hand.stand();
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

  private chips(isOne: (use: HandUse) => boolean): UseChip[] {
    const turn = this.turn();
    return turn ? turn.uses.filter(isOne).map((use) => ({ use, name: nameOf(turn, use) })) : [];
  }

  private nameOfPiece(mark: string): string {
    return this.turn()?.board.cast.find((one) => one.mark === mark)?.piece.name ?? '';
  }

  /** What a use is likely to come to against somebody, for the face it has in the turn order. */
  private aimOf(prospect: Prospect): TurnAim {
    const { is, chance, amount, feet, isDaring } = prospect;
    const shorts = {
      hit: `${Math.round(chance * 100)}%`,
      fails: `${Math.round(chance * 100)}%`,
      sure: this.said('sureShort'),
      heals: `+${Math.round(amount)}`,
      helps: '',
    };
    const told = [this.oddsOf(prospect)];
    if (feet > 0) told.push(this.said('walks', { cells: cellsOf(feet) }));
    if (isDaring) told.push(this.said('daring'));
    const isPicked = this.hand.picked().includes(prospect.who);
    return { short: shorts[is], told: told.filter((line) => line !== ''), isDaring, isPicked };
  }

  /** What a use is likely to come to against somebody, in a line. */
  private oddsOf({ who, is, chance, amount, times: whole }: Prospect): string {
    const picked = this.hand.isPicking() ? this.hand.picked() : [who];
    const times = picked.includes(who) ? shotsFor(whole, picked.length, picked.indexOf(who)) : 1;
    const average = this.said(times > 1 ? 'averageTimes' : 'average', { amount: Math.round(amount), times });
    const harm = amount > 0 ? [average] : [];
    const percent = Math.round(chance * 100);
    switch (is) {
      case 'hit':
      case 'fails':
        return [this.said(is, { percent }), ...harm].join('・');
      case 'sure':
        return [this.said('sure'), ...harm].join('・');
      case 'heals':
        return this.said('heals', { amount: Math.round(amount) });
      case 'helps':
        return '';
    }
  }

  private said(key: string, params: Record<string, number | string> = {}): string {
    return this.t(`feature.dungeonRun.hand.${key}`, params);
  }
}

function nameOf({ board: { words } }: HandTurn, { sort, name }: HandUse): string {
  return sort === 'spell' ? words.spell(name) : words.action(name);
}

function cellsOf(feet: number): number {
  return Math.floor(feet / FEET_A_CELL);
}
