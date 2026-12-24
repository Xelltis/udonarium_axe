import { ChangeDetectionStrategy, Component, computed, model } from '@angular/core';
import {
  BATTLEFIELD_CLIMATE_IDS,
  type BattlefieldClimateId,
} from '@axe/domain/tabletop/battlefield/battlefield-climate';
import {
  BATTLEFIELD_TOWN_STYLE_IDS,
  type BattlefieldTownStyleId,
} from '@axe/domain/tabletop/battlefield/battlefield-ground';
import {
  BATTLEFIELD_AMOUNTS,
  BATTLEFIELD_COMPOSITIONS,
  type BattlefieldCompositionId,
  battlefieldCompositionOf,
  battlefieldCompositionsIn,
  type BattlefieldMakeup,
  mayHaveHarbour,
} from '@axe/domain/tabletop/battlefield/battlefield-request';
import { TranslocoModule } from '@jsverse/transloco';

/** An amount a part of a battlefield may be set to, and the word it goes by. */
interface AmountChoice {
  readonly value: BattlefieldMakeup[BattlefieldPart];
  readonly word: BattlefieldAmountWord;
}

/** The words the amounts of a battlefield's parts go by. */
export const BATTLEFIELD_AMOUNT_WORDS = [...BATTLEFIELD_AMOUNTS, 'onePlace', 'twoPlaces', 'oneFort', 'some'] as const;

type BattlefieldAmountWord = (typeof BATTLEFIELD_AMOUNT_WORDS)[number];

/** What a battlefield is made up of but for the land it lies in. */
type BattlefieldPart = Exclude<keyof BattlefieldMakeup, 'climate'>;

const HOW_MUCH: readonly AmountChoice[] = BATTLEFIELD_AMOUNTS.map((value) => ({ value, word: value }));

/** What there may be more or less of on a battlefield, a row to each, in the order they are offered. */
export const BATTLEFIELD_PARTS: readonly { part: BattlefieldPart; choices: readonly AmountChoice[] }[] = [
  {
    part: 'towns',
    choices: [
      { value: 0, word: 'none' },
      { value: 1, word: 'onePlace' },
      { value: 2, word: 'twoPlaces' },
    ],
  },
  { part: 'forest', choices: HOW_MUCH },
  { part: 'mountain', choices: HOW_MUCH },
  { part: 'river', choices: HOW_MUCH },
  { part: 'lake', choices: HOW_MUCH },
  { part: 'coast', choices: HOW_MUCH },
  {
    part: 'harbour',
    choices: [
      { value: false, word: 'none' },
      { value: true, word: 'some' },
    ],
  },
  {
    part: 'forts',
    choices: [
      { value: 0, word: 'none' },
      { value: 1, word: 'oneFort' },
    ],
  },
];

/**
 * Chooses what a battlefield is made up of: the land it lies in and one of the boards offered by name there,
 * or how much there is of each part of it, which makes it a board of one's own; and what its towns are built
 * as, where it has any.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'battlefield-makeup',
  templateUrl: './battlefield-makeup.component.html',
  imports: [TranslocoModule],
})
export class BattlefieldMakeupComponent {
  readonly makeup = model.required<BattlefieldMakeup>();
  readonly townStyle = model.required<BattlefieldTownStyleId>();

  protected readonly climates = BATTLEFIELD_CLIMATE_IDS;
  /** The boards offered by name in the land it lies in. */
  protected readonly compositions = computed(() => battlefieldCompositionsIn(this.makeup().climate));
  protected readonly townStyles = BATTLEFIELD_TOWN_STYLE_IDS;
  /** The board offered by name this is, or null for one of one's own. */
  protected readonly composition = computed(() => battlefieldCompositionOf(this.makeup()));

  /** The rows as they are set, a harbour shown as left out and not to be chosen while it has nowhere to be. */
  protected readonly rows = computed(() => {
    const makeup = this.makeup();
    return BATTLEFIELD_PARTS.map(({ part, choices }) => {
      const barred = part === 'harbour' && !mayHaveHarbour(makeup);
      return { part, choices, barred, value: barred ? false : makeup[part] };
    });
  });

  protected choose(id: BattlefieldCompositionId): void {
    this.makeup.set(BATTLEFIELD_COMPOSITIONS[id]);
  }

  /** Lays it in another land: as the first board offered there, or one of one's own with as much of everything as it has. */
  protected settle(climate: BattlefieldClimateId): void {
    if (climate === this.makeup().climate) return;
    if (this.composition() !== null) this.choose(battlefieldCompositionsIn(climate)[0]);
    else this.makeup.update((makeup) => ({ ...makeup, climate }));
  }

  protected set(part: BattlefieldPart, value: AmountChoice['value']): void {
    this.makeup.update((makeup) => ({ ...makeup, [part]: value }));
  }
}
