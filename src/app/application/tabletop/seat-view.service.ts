import { computed, inject, Injectable, signal } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { SeatViewPreferenceService } from '@axe/application/ui/seat-view-preference.service';
import { triggerUpdateGameObject } from '@axe/core/event/domain-events';
import { GameTable } from '@axe/domain/tabletop/game-table';
import {
  choosingSeatView,
  choosingWhereFlat,
  followingRecommendation,
  followingView,
  forgettingFine,
  hasFine,
  keepingSeenView,
  lookFromAboveOf,
  looksDown,
  RecommendedView,
  sameRecommendation,
  SeatView,
  SeenView,
  settingFine,
  settingSeenLook,
  ViewRecommendation,
  viewRecommendationOf,
} from '@axe/domain/tabletop/seat-view';
import { TabletopDisplayOwn } from '@axe/domain/tabletop/tabletop-display';
import { adviseTopDownLook, TopDownLook, TopDownLookKey, withTopDownChoice } from '@axe/domain/tabletop/top-down-look';

/**
 * The one place this seat changes how it looks at the table, and the master what a table recommends.
 *
 * A seat is shown each table as the table recommends, or by a way of looking it chose. What it chose holds
 * for every table, or for looking straight down, only on the tables that recommend looking so. Setting
 * something of the way it is looking by leaves the view as it is gone by: only choosing a view takes a seat
 * off the recommendation, and {@link follow} takes it back.
 */
@Injectable({ providedIn: 'root' })
export class SeatViewService {
  private readonly tabletop = inject(TabletopService);
  private readonly preference = inject(SeatViewPreferenceService);
  private readonly roles = inject(RolePermissionService);

  /** What this seat last had each table recommend, by the table, for as long as the page is open. */
  private readonly written = signal<ReadonlyMap<string, ViewRecommendation>>(new Map());

  /** How this seat looks at the table in view now. */
  readonly seen = this.tabletop.seenView;

  /** What the table in view recommends, or what something going on recommends in its place. */
  readonly recommendation = this.tabletop.viewRecommendation;

  /** Whether what is recommended now is what this seat wrote on the table in view itself, so is no news to it. */
  readonly recommendedHere = computed(() => {
    const own = this.written().get(this.tabletop.tableInView());
    return own !== undefined && sameRecommendation(own, this.recommendation());
  });

  /** Whether this seat has set anything of the way it is looking by. */
  readonly hasFine = computed(() => hasFine(this.preference.choice(), this.seen().view));

  /** How the table is shown from straight above, or would be by this seat's own look while it looks along it. */
  readonly look = computed(() => lookFromAboveOf(this.preference.choice(), this.seen()));

  /** What this seat has said of how it looks at the table, for telling a change it made from one made for it. */
  readonly choice = this.preference.choice;

  /** Whether this seat goes by the view each table recommends, with a look of its own from above or without. */
  readonly followsView = computed(() => this.preference.choice().chosen === null);

  /** The way this seat looks at the tables that recommend looking straight down while it goes by the rest, or null. */
  readonly whereFlat = computed(() => (this.followsView() ? this.preference.choice().whereFlat : null));

  /** Whether this seat, looking down on the table by its own choice, goes by what the table says of its look. */
  readonly followsLook = computed(() => this.preference.choice().fine[this.seen().view].followsLook);

  /** Whether this seat looks along the table corner on now, or would once it chose to look along it. */
  readonly isometricAlong = computed(() => {
    const seen = this.seen();
    return seen.view === 'perspective' ? seen.isometric : this.preference.choice().fine.perspective.isometric;
  });

  /** Looks at every table one way from now on. */
  choose(view: SeatView): void {
    this.preference.update((choice) => choosingSeatView(choice, view, this.seen()));
  }

  /** Looks at every table as the seat was shown one, taking that as its own choice. */
  keep(seen: SeenView): void {
    this.preference.update((choice) => keepingSeenView(choice, seen));
  }

  /**
   * Goes back to looking at each table by the view it recommends, with the map or the display of its own it
   * had for the tables that recommend looking straight down. It changes nothing for a seat that does.
   */
  followView(): void {
    if (!this.followsView()) this.preference.update(followingView);
  }

  /** Goes by the whole of what each table recommends, its look from above among it. */
  follow(): void {
    this.preference.update(followingRecommendation);
  }

  /** Looks along the table corner on and without perspective, or in perspective again. */
  setIsometric(isometric: boolean): void {
    this.preference.update((choice) =>
      settingFine(choosingSeatView(choice, 'perspective', this.seen()), 'perspective', { isometric })
    );
  }

  /**
   * Takes one choice of how the table is shown from straight above, or lets go of it, the look being this
   * seat's own from then on: for the way this seat is looking down on the table by, or while it looks along
   * the table, for the way it next looks down on one, which it is not moved to.
   */
  chooseLook(key: TopDownLookKey, taken: boolean): void {
    const look = withTopDownChoice(this.look(), key, taken);
    this.preference.update((choice) => settingSeenLook(choice, this.seen(), look));
  }

  /** Is shown the table from straight above as it was before, taking that look as its own. */
  keepLook(before: SeenView): void {
    this.preference.update((choice) => settingSeenLook(choice, this.seen(), before.look));
  }

  /** Goes by what each table says of how it is shown from straight above, or by this seat's own look. */
  setFollowsLook(followsLook: boolean): void {
    this.preference.update((choice) => settingFine(choice, this.seen().view, { followsLook }));
  }

  /**
   * Has the way this seat looks straight down hold only on the tables that recommend looking so, the others
   * being looked at as they recommend, or on every table. It does nothing while the seat looks along one.
   */
  setOnlyWhereFlat(onlyThere: boolean): void {
    const { view } = this.seen();
    if (looksDown(view)) this.preference.update((choice) => choosingWhereFlat(choice, view, onlyThere));
  }

  /** Sets how a flat table is drawn and reached on this screen, for the way this seat is looking by. */
  setDisplay(display: TabletopDisplayOwn): void {
    this.preference.update((choice) => settingFine(choice, this.seen().view, {}, display));
  }

  /** Sets how wide a square is meant to measure on this screen, which is the screen's whichever way it is looked by. */
  setCellMm(cellMm: number): void {
    this.preference.update((choice) => settingFine(choice, 'tabletop', {}, { cellMm }));
  }

  /** Puts what this seat set for the way it is looking by back to what that way comes with. */
  forgetFine(): void {
    this.preference.update((choice) => forgettingFine(choice, this.seen().view));
  }

  /**
   * Has a table recommend a way of looking at it to the seats that have chosen none. Whoever may change
   * the board may.
   */
  recommend(view: RecommendedView, table: GameTable | null): boolean {
    if (!table || !this.roles.canEditBoard()) return false;
    table.mode2d = view === 'flat';
    triggerUpdateGameObject(table.toContext());
    this.wrote(table);
    return true;
  }

  /**
   * Has a table say how it is best shown from straight above, to the seats that look down on it as it
   * recommends and those that go by its look, or say nothing of it for null. Only the master may.
   */
  recommendLook(look: TopDownLook | null, table: GameTable | null): boolean {
    if (!table || !this.roles.isGameMaster()) return false;
    adviseTopDownLook(table, look);
    this.wrote(table);
    return true;
  }

  private wrote(table: GameTable): void {
    this.written.set(new Map(this.written()).set(table.identifier, viewRecommendationOf(table)));
  }
}
