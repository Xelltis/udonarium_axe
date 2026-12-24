import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { CampSheet } from '@axe/application/adventure/adventure-camp.service';
import type { ShopBar } from '@axe/application/adventure/adventure-shop.service';
import type { AfreshAsked } from '@axe/domain/rules5e/choosing-afresh';
import { COUNTRIES, type Country } from '@axe/domain/rules5e/journeys';
import { PickSelectComponent } from '@axe/features/dungeon-run/pick-select/pick-select.component';
import { TranslocoModule } from '@jsverse/transloco';

/** The hours of a journey, and the days of a stay, there are to choose from. */
const HOURS = [1, 2, 4, 6, 8, 10, 12, 16] as const;
const DAYS = [1, 3, 7, 14, 30] as const;

/**
 * How the party goes about it with no fight on, as one of it settles that: a list for each thing there is to settle,
 * then a journey over land and days spent in a town, each with what goes into it and a button to have it done, the way
 * to the shop, and what there is left to eat, to drink and to see by. It lies in the grid of the band it is in.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'camp-rows',
  templateUrl: './camp-rows.component.html',
  host: { class: 'contents' },
  imports: [FormsModule, PickSelectComponent, TranslocoModule],
})
export class CampRowsComponent {
  readonly sheet = input.required<CampSheet>();
  /** Why nobody can go to the shop now, blank where they can; null where that is not for this seat. */
  readonly shut = input<ShopBar | '' | null>(null);

  /** Something settled, or to be done. */
  readonly chosen = output<AfreshAsked>();
  /** The party goes to the shop. */
  readonly shops = output();

  protected readonly hoursOffered = HOURS;

  protected readonly country = signal<string>(COUNTRIES[0]);
  protected readonly hours = signal(8);
  protected readonly road = signal(false);
  protected readonly gallop = signal(false);

  /** The days there are to choose from, as many as it takes till everything is done among them. */
  protected readonly daysOffered = computed(() => {
    const { daysTillDone: till } = this.sheet();
    return [...new Set([...DAYS, ...(till > 0 ? [till] : [])])]
      .sort((a, b) => a - b)
      .map((days) => ({ days, isTillDone: days === till }));
  });
  protected readonly days = linkedSignal<number, number>({
    source: () => this.sheet().daysTillDone || DAYS[0],
    computation: (till, last) => (last && last.value !== last.source ? last.value : till),
  });
  protected readonly cost = computed(() => this.sheet().costOf(this.days()));
  protected readonly isBarred = computed(() => this.sheet().bar !== null);

  protected pick(id: string, option: string): void {
    this.chosen.emit({ is: 'pick', id, option });
  }

  protected travel(event: Event): void {
    event.stopPropagation();
    const country = COUNTRIES.find((one): one is Country => one === this.country());
    if (!country) return;
    this.chosen.emit({
      is: 'travel',
      country,
      hours: this.hours(),
      ...(this.road() ? { road: true } : {}),
      ...(this.gallop() && this.sheet().gallop === 'may' ? { gallop: true } : {}),
    });
  }

  protected shop(event: Event): void {
    event.stopPropagation();
    this.shops.emit();
  }

  protected stay(event: Event): void {
    event.stopPropagation();
    this.chosen.emit({ is: 'stay', days: this.days() });
  }
}
