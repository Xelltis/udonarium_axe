import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { HandTurnService } from '@axe/application/adventure/hand-turn.service';
import { TranslocoPipe } from '@jsverse/transloco';

/** Somebody picked out for a share of the hit points a spell divides, as it is laid out to be chosen. */
interface ShareChip {
  readonly who: string;
  readonly name: string;
  readonly share: number;
  readonly most: number;
}

/**
 * How the hit points a spell divides go to those picked out for it, a number to each to be stepped or typed, with what
 * is left of them all. It lays out nothing while what has been taken up divides none.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'heal-shares',
  imports: [TranslocoPipe],
  templateUrl: './heal-shares.component.html',
  host: { class: 'inline-flex flex-wrap items-center justify-center gap-1.5 empty:hidden' },
})
export class HealSharesComponent {
  private readonly hand = inject(HandTurnService);

  /** What each of those about goes by, by their marks. */
  readonly nameOf = input.required<(who: string) => string>();

  protected readonly chips = computed<readonly ShareChip[]>(() =>
    [...(this.hand.divided() ?? [])].map(([who, share]) => ({
      who,
      name: this.nameOf()(who),
      share,
      most: this.hand.mostFor(who),
    }))
  );
  protected readonly store = computed(() => this.hand.armed()?.divides ?? 0);
  protected readonly left = computed(() => this.store() - this.chips().reduce((sum, { share }) => sum + share, 0));

  protected step({ who, share }: ShareChip, by: number, event: Event): void {
    event.stopPropagation();
    this.hand.divide(who, share + by);
  }

  protected typed({ who, share }: ShareChip, event: Event): void {
    const input = event.target as HTMLInputElement;
    const typed = Number.parseInt(input.value, 10);
    this.hand.divide(who, Number.isNaN(typed) ? share : typed);
    input.value = String(this.hand.divided()?.get(who) ?? share);
  }
}
