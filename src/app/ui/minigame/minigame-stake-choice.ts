import { computed, inject, signal } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { MinigamePurseService } from '@axe/application/minigame/minigame-purse.service';
import { MinigameStakeService } from '@axe/application/minigame/minigame-stake.service';
import type { MinigameStake } from '@axe/domain/minigame/minigame-stake';
import { formatPoints } from '@axe/ui/minigame/minigame-points';

/** What may be staked, as the list of stakes offers it. */
export interface MinigameStakeOption {
  /** Tells the option apart: `points`, or the character and the item, as JSON. */
  readonly key: string;
  readonly stake: MinigameStake;
  readonly label: string;
  /** What the stake holds now, the most that may be bet out of it. */
  readonly held: number;
}

/** The characters whose numbers may be staked, each with its numbers, as the list of stakes groups them. */
export interface MinigameStakeGroup {
  readonly name: string;
  readonly options: readonly MinigameStakeOption[];
}

/** The key of the points this browser keeps among the stakes offered. */
export const POINTS_STAKE_KEY = 'points';

/**
 * What a game's panel offers to stake and which is chosen: the points this browser keeps, and the
 * numbers on the sheets of the characters this seat may stake, its own, whose names it knows, and every
 * one for the game master, who sees every name. Made where something may be injected, one to a panel.
 */
export class MinigameStakeChoice {
  private readonly stakes = inject(MinigameStakeService);
  private readonly purse = inject(MinigamePurseService);
  private readonly t = inject(TRANSLATE_FN);

  /** The key of the option chosen. */
  readonly key = signal(POINTS_STAKE_KEY);

  readonly pointsOption = computed<MinigameStakeOption>(() => ({
    key: POINTS_STAKE_KEY,
    stake: { kind: 'points' },
    label: this.t('feature.minigame.stakePoints', { points: formatPoints(this.purse.points()) }),
    held: this.purse.points(),
  }));

  readonly groups = computed<MinigameStakeGroup[]>(() =>
    this.stakes.stakeChoices().map(({ character, items }) => ({
      name: character.name,
      options: items.map((item) => ({
        key: JSON.stringify([character.identifier, item.element.identifier]),
        stake: { kind: 'item', character: character.identifier, item: item.element.identifier },
        label: this.t('feature.minigame.stakeItem', { item: item.element.name, value: formatPoints(item.value) }),
        held: item.value,
      })),
    }))
  );

  /** The stake chosen, the points where what was chosen is no longer offered. */
  readonly chosen = computed<MinigameStakeOption>(() => {
    const key = this.key();
    if (key !== POINTS_STAKE_KEY) {
      for (const group of this.groups()) {
        const found = group.options.find((option) => option.key === key);
        if (found) return found;
      }
    }
    return this.pointsOption();
  });

  /** A stake named short, as a list of bets names it: the points, a character's item, or one gone. */
  shortLabelOf(stake: MinigameStake): string {
    if (stake.kind === 'points') return this.t('feature.minigame.stakePointsShort');
    const names = this.stakes.stakeNames(stake);
    return names ? this.t('feature.minigame.stakeItemShort', names) : this.t('feature.minigame.stakeGone');
  }
}
