import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import {
  AtHandService,
  type KegAtHand,
  type SnareAtHand,
  type ThingAtHand,
  type UnawareBand,
} from '@axe/application/adventure/at-hand.service';
import { zoneOfFloor } from '@axe/domain/adventure/adventure-zone';
import type { OpenedKind } from '@axe/domain/adventure/run-things';
import { ThingPressService } from '@axe/features/dungeon-run/thing-press.service';
import { ClearBandDirective } from '@axe/ui/directives/clear-band.directive';
import { TableToolDirective } from '@axe/ui/directives/table-tool.directive';
import { Z_TABLE_BANDS } from '@axe/ui/z-layers';
import { TranslocoModule } from '@jsverse/transloco';

/** What each kind of thing to open is marked with: one opened, one read through, or one broken. */
const ICONS: Readonly<Record<OpenedKind, string>> = {
  treasureChest: 'lock_open',
  sarcophagus: 'lock_open',
  wardrobe: 'lock_open',
  bookshelf: 'menu_book',
  barrel: 'gavel',
  crate: 'gavel',
  storageJars: 'gavel',
};

/**
 * The band at the foot of the table for what the party may do where they stand while no fight is on: what
 * strikes foes who have not noticed them, and what that is good for, the kegs of powder foes stand by, the traps they know of and stand by, what
 * there is to open beside them, and the stairs they have come to. It stands where the bands of a fight do, and goes as one begins.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'explore-band',
  templateUrl: './explore-band.component.html',
  host: { class: 'contents' },
  imports: [ClearBandDirective, TableToolDirective, TranslocoModule],
  providers: [AtHandService, ThingPressService],
})
export class ExploreBandComponent {
  private readonly atHand = inject(AtHandService);

  protected readonly zIndex = Z_TABLE_BANDS;
  protected readonly icons = ICONS;
  protected readonly strike = this.atHand.strike;
  /** What there is to open, those of one kind together, as beside several chests it does not matter which is first. */
  protected readonly things = computed(() => {
    const kinds = new Map<OpenedKind, ThingAtHand[]>();
    for (const one of this.atHand.inReach()) kinds.set(one.thing.kind, [...(kinds.get(one.thing.kind) ?? []), one]);
    return [...kinds].map(([kind, all]) => ({ kind, count: all.length, first: all[0] }));
  });
  /** The traps to see to, the first of each kind, as one is seen to after another. */
  protected readonly snares = computed(() => {
    const near = this.atHand.snares().filter(({ by }) => by !== null);
    return near.filter(({ snare: { kind } }, at) => near.findIndex((one) => one.snare.kind === kind) === at);
  });
  /** The kegs of powder to light, one for each blast, as kegs that set one another off all go up together. */
  protected readonly kegs = computed(() => {
    const kegs = this.atHand.kegs();
    return kegs.filter(({ blast }, at) => kegs.findIndex((one) => one.blast === blast) === at);
  });
  protected readonly below = computed(() => {
    const floor = this.atHand.below();
    return floor === null ? null : { floor, zone: zoneOfFloor(floor).id };
  });

  constructor() {
    inject(ThingPressService);
  }

  protected press(band: UnawareBand, event: Event): void {
    event.stopPropagation();
    this.atHand.at(band);
  }

  protected open(thing: ThingAtHand, event: Event): void {
    event.stopPropagation();
    this.atHand.openThing(thing);
  }

  protected seeTo(snare: SnareAtHand, event: Event): void {
    event.stopPropagation();
    this.atHand.seeTo(snare);
  }

  protected light(keg: KegAtHand, event: Event): void {
    event.stopPropagation();
    this.atHand.light(keg);
  }

  protected goDown(event: Event): void {
    event.stopPropagation();
    this.atHand.goDown();
  }
}
