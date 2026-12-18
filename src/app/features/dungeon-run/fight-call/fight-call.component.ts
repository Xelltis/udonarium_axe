import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FightCallService } from '@axe/application/adventure/fight-call.service';
import { TableCoverService } from '@axe/application/tabletop/table-cover.service';
import { OverlayModeService } from '@axe/application/ui/overlay-mode.service';
import {
  crackOutline,
  foePlaces,
  heroPlaces,
  letterSize,
  lightShards,
} from '@axe/features/dungeon-run/fight-call/fight-call-look';
import { FightMotionDirective } from '@axe/features/dungeon-run/fight-call/fight-motion.directive';
import { playFightSting } from '@axe/features/dungeon-run/fight-call/fight-sting-player';
import { Z_TABLE_BANDS } from '@axe/ui/z-layers';
import { TranslocoService } from '@jsverse/transloco';

/** The name the start of a fight lies over the table by. */
const COVER = 'fight-call';

/** How much later each letter is slammed on than the one before it, and each foe seen than the one in front, in ms. */
const LETTER_LATER_MS = 55;
const FOE_LATER_MS = 40;

/**
 * The start of a fight, told of across the table for as long as `FightCallService` calls it: the party on
 * one half and their foes on the other, over whatever is open there, and letting every press through.
 *
 * Everything in it is measured by the table it stands over, so that it fills a narrow one as it does a wide
 * one. It is heard as well as seen, except on an overlay for streaming. While it is there the table draws
 * nothing for what moves on it by itself, for it to move smoothly over a table that is mostly hidden.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'fight-call',
  templateUrl: './fight-call.component.html',
  imports: [FightMotionDirective],
  host: {
    class: 'table-inset-x table-inset-y pointer-events-none absolute overflow-hidden select-none @container-size',
    '[style.z-index]': 'layer',
    'data-testid': 'fight-call',
  },
})
export class FightCallComponent {
  private readonly call = inject(FightCallService);
  private readonly transloco = inject(TranslocoService);

  protected readonly layer = Z_TABLE_BANDS;
  protected readonly shards = lightShards();
  protected readonly crack = crackOutline();
  protected readonly isAmbush = this.call.ambush;

  private readonly language = toSignal(this.transloco.langChanges$, { initialValue: this.transloco.getActiveLang() });

  protected readonly title = computed(() =>
    this.transloco.translate<string>(
      this.isAmbush() ? 'feature.dungeonRun.ambushCall' : 'feature.dungeonRun.fightCall',
      {},
      this.language()
    )
  );

  protected readonly letters = computed(() =>
    [...this.title()].map((letter, at) => ({ letter, later: at * LETTER_LATER_MS }))
  );

  protected readonly letterSize = computed(() => letterSize(this.title()));

  protected readonly heroes = computed(() => {
    const { heroes } = this.call.sides();
    return heroPlaces(heroes.length).flatMap((place, at) => (heroes[at] ? [{ ...place, picture: heroes[at] }] : []));
  });

  protected readonly foes = computed(() => {
    const { foes } = this.call.sides();
    return foePlaces(foes.map(({ count }) => count)).flatMap(({ kind, ...place }, at) =>
      foes[kind].picture ? [{ ...place, picture: foes[kind].picture, later: at * FOE_LATER_MS }] : []
    );
  });

  protected readonly names = computed(() => this.call.sides().foes);

  constructor() {
    const cover = inject(TableCoverService);
    cover.cover(COVER, true);
    inject(DestroyRef).onDestroy(() => cover.cover(COVER, false));
    const overlay = inject(OverlayModeService);
    afterNextRender(() => {
      if (!overlay.active()) playFightSting({ sprung: this.call.sprung() });
    });
  }
}
