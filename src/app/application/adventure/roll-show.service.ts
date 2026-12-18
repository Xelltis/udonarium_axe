import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { DiceRenderService } from '@axe/application/dice/dice-render.service';
import { DiceThrowService } from '@axe/application/dice/dice-throw.service';
import { MyDiceService } from '@axe/application/dice/my-dice.service';
import { MotionService } from '@axe/application/ui/motion.service';
import { OverlayModeService } from '@axe/application/ui/overlay-mode.service';
import { rollsShown$ } from '@axe/core/event/domain-events';
import type { RollEnd, RollsShownEvent, ShownRoll } from '@axe/core/event/rolls-shown';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { initialOf } from '@axe/domain/character/piece-gauge';
import { type DiceLook, isPlainDiceLook, PLAIN_DICE_LOOK, wornDiceLook } from '@axe/domain/dice/dice-3d/dice-look';
import type { Tray } from '@axe/domain/dice/dice-3d/throw-validation';
import { closeTrayFor } from '@axe/domain/dice/dice-3d/tray-size';
import type { DiceRollOutcome } from '@axe/domain/dice/dice-roll-detail';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';

/** How wide the picture dice are thrown in is, over how high it is. */
export const ROLL_ASPECT = 2.35;
/** How long dice stay on show once they have come to rest, unless others take their place, in ms. */
export const ROLL_HOLD_MS = 1800;
/** The colour of the party's dice, and of their foes'. */
export const PARTY_DICE = '#1d4f91';
export const FOE_DICE = '#7d1d1d';

const OUTCOME: Partial<Record<RollEnd, DiceRollOutcome>> = { crit: 'critical', fumble: 'fumble' };

/** Somebody who rolls or is rolled at, as they are shown beside the dice. */
export interface RollFace {
  /** The address of their picture, or an empty string where they have none. */
  readonly image: string;
  /** What stands in for the picture. */
  readonly initial: string;
  readonly name: string;
  readonly isFoe: boolean;
}

/** A roll on show: whose it is, at whom, and the throw its dice are drawn from. */
export interface RollOnShow {
  /** What its throw is kept by (see {@link DiceThrowService.throwApart}). */
  readonly key: string;
  readonly tray: Tray;
  readonly who: RollFace;
  readonly at: RollFace | null;
  readonly told: ShownRoll;
}

/** The dice on show: what they are rolled for, and the roll they go on from where the deed began with one. */
export interface RollShow {
  readonly what: string;
  readonly rolls: readonly RollOnShow[];
  readonly from: RollOnShow | null;
}

/**
 * The dice an adventure rolls, shown to every seat as they fall: thrown in the colours of whoever rolls,
 * or in this seat's own where it plays them, and told of once they have come to rest.
 *
 * Nothing of them is kept, and a seat that comes while they fall does not see them.
 */
@Injectable({ providedIn: 'root' })
export class RollShowService {
  private readonly adventure = inject(AdventureRunService);
  private readonly names = inject(PieceNameService);
  private readonly throws = inject(DiceThrowService);
  private readonly myDice = inject(MyDiceService);
  private readonly motion = inject(MotionService);
  private readonly overlay = inject(OverlayModeService);
  private readonly store = inject(ObjectStore);

  private readonly onShow = signal<RollShow | null>(null);
  private readonly isOut = signal(false);
  private timer: ReturnType<typeof setTimeout> | null = null;

  /** The dice on show now. */
  readonly show = this.onShow.asReadonly();

  /** Whether they have come to rest, for what they came to to be told. */
  readonly settled = this.isOut.asReadonly();

  constructor() {
    const destroyRef = inject(DestroyRef);
    rollsShown$.subscribe((event) => this.take(event), destroyRef);
    destroyRef.onDestroy(() => this.clear());
    this.throws.ready();
    inject(DiceRenderService).ready();
  }

  private take({ what, rolls, goesOn, ms }: RollsShownEvent): void {
    const before = this.onShow();
    const from = goesOn && before ? (before.from ?? only(before.rolls)) : null;
    this.clear();
    const time = this.motion.enabled() ? ms : 0;
    this.onShow.set({ what, rolls: rolls.map((roll) => this.thrown(roll, time)), from });
    if (time > 0 && !this.overlay.active()) SoundEffect.playLocal(PresetSound.diceRoll1);
    this.after(time, () => {
      this.isOut.set(true);
      this.after(ROLL_HOLD_MS, () => this.clear());
    });
  }

  private thrown(told: ShownRoll, ms: number): RollOnShow {
    const tray = closeTrayFor(told.dice.length);
    const look = this.lookFor(told);
    const key = this.throws.throwApart({
      faces: told.dice,
      color: look.body || (told.isFoe ? FOE_DICE : PARTY_DICE),
      look,
      tray,
      outcome: (told.end && OUTCOME[told.end]) ?? '',
      ms,
    });
    return { key, tray, told, who: this.faceOf(told.who, told.isFoe), at: this.atOf(told) };
  }

  /** How dice look: as this seat's own where it plays whoever rolls them. */
  private lookFor({ who, isFoe }: ShownRoll): DiceLook {
    const own = wornDiceLook(this.myDice.look());
    const piece = this.pieceOf(who);
    return !isFoe && !isPlainDiceLook(own) && piece && this.adventure.mayPlay(piece) ? own : PLAIN_DICE_LOOK;
  }

  private atOf({ at, isFoe }: ShownRoll): RollFace | null {
    return at === '' ? null : this.faceOf(at, !isFoe);
  }

  private faceOf(identifier: string, isFoe: boolean): RollFace {
    const piece = this.pieceOf(identifier);
    if (!piece) return { image: '', initial: '?', name: '', isFoe };
    const name = this.names.shown(piece);
    return { image: piece.imageFile.url, initial: initialOf(name), name, isFoe };
  }

  private pieceOf(identifier: string): GameCharacter | null {
    const piece = identifier === '' ? null : this.store.get(identifier);
    return piece instanceof GameCharacter ? piece : null;
  }

  private after(ms: number, work: () => void): void {
    this.timer = setTimeout(work, ms);
  }

  private clear(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.throws.letGo((this.onShow()?.rolls ?? []).map(({ key }) => key));
    this.onShow.set(null);
    this.isOut.set(false);
  }
}

function only<T>(list: readonly T[]): T | null {
  return list.length === 1 ? list[0] : null;
}
