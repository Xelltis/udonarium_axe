import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { HandTurnService } from '@axe/application/adventure/hand-turn.service';
import { type RollOnShow, RollShowService } from '@axe/application/adventure/roll-show.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { MobileLayoutService } from '@axe/application/ui/mobile-layout.service';
import type { RollEnd, ShownRoll } from '@axe/core/event/rolls-shown';
import { RollFaceComponent } from '@axe/features/dungeon-run/roll-show/roll-face.component';
import { rollSum } from '@axe/features/dungeon-run/roll-show/roll-sum';
import { RollTrayComponent } from '@axe/features/dungeon-run/roll-show/roll-tray.component';
import { ClearBandDirective } from '@axe/ui/directives/clear-band.directive';
import { Z_TABLE_BANDS } from '@axe/ui/z-layers';
import { TranslocoService } from '@jsverse/transloco';

const GROUP = 'feature.dungeonRun.roll';

/** The colour what became of a roll is told in. */
const COLOURS: Readonly<Record<RollEnd, string>> = {
  hit: '#ffd166',
  crit: '#ffd166',
  miss: '#cfc6b6',
  fumble: '#ff8d84',
  made: '#8fd0ff',
  failed: '#ffb3ad',
  harm: '#ffb3ad',
  heal: '#9be8a8',
  shield: '#8fd0ff',
};

/** How large dice and the faces beside them are shown, in CSS pixels. */
interface Sizes {
  /** How high the picture the dice are drawn in is. */
  readonly drawn: number;
  readonly face: number;
  /** How high the room dice are given is, how wide for one of them, and for each more. */
  readonly height: number;
  readonly width: number;
  readonly more: number;
}

/** The sizes of one roll on its own, with how high the room is for more dice than one, which fall apart, and its widest. */
interface LoneSizes extends Sizes {
  readonly several: number;
  readonly widest: number;
}

/** The sizes of each of several rolled at once, with how wide each of them is, and how many stand side by side. */
interface ManySizes extends Sizes {
  readonly each: number;
  readonly abreast: number;
}

const LONE: LoneSizes = { drawn: 190, face: 60, height: 104, width: 150, more: 50, several: 140, widest: 400 };
const LONE_SMALL: LoneSizes = { drawn: 132, face: 46, height: 76, width: 104, more: 32, several: 100, widest: 240 };
const MANY: ManySizes = { drawn: 104, face: 42, height: 54, width: 72, more: 34, each: 136, abreast: 6 };
const MANY_SMALL: ManySizes = { drawn: 76, face: 32, height: 42, width: 50, more: 22, each: 88, abreast: 4 };

/**
 * The dice an adventure rolls, shown at the foot of the table with nothing behind them: whoever rolls on one side
 * and whom it is at on the other, the dice falling between them, and what they came to under them once they have
 * come to rest. Where several roll at once, each has a die beside their face.
 *
 * It stands over the band there is at the foot of the table, but for a turn this seat plays: the band of that
 * makes way for it while what was asked for is done, and it goes as the band comes back. It keeps clear of the
 * windows floating there as the bands do. All it tells stands in the chat as well, so it is kept from those who
 * hear the screen read.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'roll-show',
  templateUrl: './roll-show.component.html',
  host: { class: 'contents' },
  imports: [ClearBandDirective, RollFaceComponent, RollTrayComponent],
})
export class RollShowComponent {
  private readonly rolls = inject(RollShowService);
  private readonly hand = inject(HandTurnService);
  private readonly mobile = inject(MobileLayoutService);
  private readonly transloco = inject(TranslocoService);
  private readonly language = toSignal(this.transloco.langChanges$);

  protected readonly zIndex = Z_TABLE_BANDS;
  protected readonly settled = this.rolls.settled;

  /** Whether they are rolled in a turn this seat plays. */
  protected readonly isInHand = computed(() => this.hand.laidOut() !== null);

  protected readonly shown = computed(() => (this.isInHand() && !this.hand.isBusy() ? null : this.rolls.show()));

  /** The one roll on show, where it is no more than that. */
  protected readonly only = computed(() => {
    const rolls = this.shown()?.rolls ?? [];
    return rolls.length === 1 ? rolls[0] : null;
  });

  protected readonly lone = computed(() => (this.mobile.isActive() ? LONE_SMALL : LONE));
  protected readonly many = computed(() => (this.mobile.isActive() ? MANY_SMALL : MANY));

  /** The room the dice of the one roll on show are given. */
  protected readonly room = computed(() => {
    const { height, several, width, more, widest } = this.lone();
    const count = this.only()?.told.dice.length ?? 1;
    return { width: Math.min(widest, width + more * (count - 1)), height: count > 1 ? several : height };
  });

  /** How wide those who roll at once stand, in as few rows as hold them, each of about as many. */
  protected readonly abreast = computed(() => {
    const { each, abreast } = this.many();
    const count = this.shown()?.rolls.length ?? 1;
    return each * Math.ceil(count / Math.ceil(count / abreast));
  });

  /** The room the dice of one of those who roll at once are given across. */
  protected roomOfEach({ told }: RollOnShow): number {
    const { width, more } = this.many();
    return width + more * (told.dice.length - 1);
  }

  /** What each of those who roll at once has to come to, where it is the same for them all. */
  protected readonly forAll = computed(() => {
    const told = (this.shown()?.rolls ?? []).map((roll) => this.againstOf(roll.told));
    return told.length > 1 && told.every((one) => one === told[0]) ? told[0] : '';
  });

  protected read(message: string): string {
    return decodeI18nMessage(message, this.say);
  }

  protected sumOf(told: ShownRoll): string {
    return rollSum(told) || (told.against === undefined ? '' : `${told.total}`);
  }

  protected againstOf({ against, isArmour }: ShownRoll): string {
    if (against === undefined) return '';
    return this.say(`${GROUP}.${isArmour ? 'againstArmour' : 'against'}`, { against });
  }

  protected endOf(end: RollEnd | undefined): string {
    return end ? this.say(`${GROUP}.end.${end}`) : '';
  }

  protected colourOf(end: RollEnd | undefined): string | null {
    return end ? COLOURS[end] : null;
  }

  protected isGreat(end: RollEnd | undefined): boolean {
    return end === 'crit' || end === 'fumble';
  }

  private readonly say = (key: string, params: Record<string, unknown> = {}): string => {
    this.language();
    return this.transloco.translate(key, params);
  };
}
