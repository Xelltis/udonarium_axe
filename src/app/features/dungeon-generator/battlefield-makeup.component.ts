import { ChangeDetectionStrategy, Component, computed, model } from '@angular/core';
import {
  BATTLEFIELD_TOWN_STYLE_IDS,
  type BattlefieldTownStyleId,
} from '@axe/domain/tabletop/battlefield/battlefield-ground';
import {
  BATTLEFIELD_AMOUNTS,
  BATTLEFIELD_COMPOSITION_IDS,
  BATTLEFIELD_COMPOSITIONS,
  type BattlefieldCompositionId,
  battlefieldCompositionOf,
  type BattlefieldMakeup,
  mayHaveHarbour,
} from '@axe/domain/tabletop/battlefield/battlefield-request';
import { TranslocoModule } from '@jsverse/transloco';

/** An amount a part of a battlefield may be set to, and the word it goes by. */
interface AmountChoice {
  readonly value: BattlefieldMakeup[keyof BattlefieldMakeup];
  readonly word: BattlefieldAmountWord;
}

/** The words the amounts of a battlefield's parts go by. */
export const BATTLEFIELD_AMOUNT_WORDS = [...BATTLEFIELD_AMOUNTS, 'onePlace', 'twoPlaces', 'oneFort', 'some'] as const;

type BattlefieldAmountWord = (typeof BATTLEFIELD_AMOUNT_WORDS)[number];

const HOW_MUCH: readonly AmountChoice[] = BATTLEFIELD_AMOUNTS.map((value) => ({ value, word: value }));

/** What a battlefield is made up of, a row to each, in the order they are offered, with what each may be set to. */
export const BATTLEFIELD_PARTS: readonly { part: keyof BattlefieldMakeup; choices: readonly AmountChoice[] }[] = [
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
 * Chooses what a battlefield is made up of: one of the boards offered by name, or how much there is of
 * each part of it, which makes it a board of one's own; and what its towns are built as, where it has
 * any.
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

  protected readonly compositions = BATTLEFIELD_COMPOSITION_IDS;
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

  protected set(part: keyof BattlefieldMakeup, value: AmountChoice['value']): void {
    this.makeup.update((makeup) => ({ ...makeup, [part]: value }));
  }
}
