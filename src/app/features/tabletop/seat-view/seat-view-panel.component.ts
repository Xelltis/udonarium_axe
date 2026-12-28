import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { SeatViewService } from '@axe/application/tabletop/seat-view.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { TopDownLookService } from '@axe/application/tabletop/top-down-look.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { ViewLockService } from '@axe/application/ui/view-lock.service';
import { looksDown, SEAT_VIEWS, SeatView } from '@axe/domain/tabletop/seat-view';
import { TOP_DOWN_LOOK_KEYS, TopDownLookKey } from '@axe/domain/tabletop/top-down-look';
import { SeatViewAroundComponent } from '@axe/features/tabletop/seat-view/seat-view-around.component';
import { seatViewNameKey, summarizeTopDownLook } from '@axe/features/tabletop/seat-view/seat-view-names';
import { SeatViewRealSizeComponent } from '@axe/features/tabletop/seat-view/seat-view-real-size.component';
import { ViewRecommendationFieldComponent } from '@axe/features/tabletop/seat-view/view-recommendation-field.component';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * How this seat looks at the table, chosen from three pictures: along it, straight down on it as on a map,
 * or on a screen laid on a table with readers around it.
 *
 * The picture the table recommends wears a tag, and a line under them says whether this seat goes by that
 * or by its own choice. What is finer than that is folded away under the way it belongs to, and the master
 * alone is shown what the table recommends to be changed.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'seat-view-panel',
  templateUrl: './seat-view-panel.component.html',
  host: { class: 'block' },
  imports: [
    FormsModule,
    NgTemplateOutlet,
    SeatViewAroundComponent,
    SeatViewRealSizeComponent,
    TranslocoModule,
    ViewRecommendationFieldComponent,
  ],
})
export class SeatViewPanelComponent {
  private readonly panelService = inject(PanelService);
  private readonly tabletop = inject(TabletopService);
  private readonly seatView = inject(SeatViewService);
  private readonly topDownLook = inject(TopDownLookService);
  private readonly viewLock = inject(ViewLockService);
  private readonly roles = inject(RolePermissionService);
  private readonly language = inject(LanguageService);
  private readonly t = inject(TRANSLATE_FN);

  protected readonly views = SEAT_VIEWS;
  protected readonly lookKeys = TOP_DOWN_LOOK_KEYS;

  protected readonly seen = this.seatView.seen;
  protected readonly recommendation = this.seatView.recommendation;
  protected readonly hasFine = this.seatView.hasFine;
  protected readonly nameKey = computed(() => seatViewNameKey(this.seen()));
  protected readonly followsLook = this.seatView.followsLook;
  protected readonly followsView = this.seatView.followsView;

  /** The name of the way this seat looks down on the tables that recommend that, the rest being gone by, or null. */
  protected readonly whereFlatNameKey = computed(() => {
    const view = this.seatView.whereFlat();
    return view ? seatViewNameKey({ view, isometric: false }) : null;
  });

  /** What the table in view says of how it is shown from straight above, named in a line, or empty for nothing. */
  protected readonly advisedLook = computed(() => {
    const { advised } = this.recommendation();
    return advised ? summarizeTopDownLook(advised, this.t, this.language.currentLang()) : '';
  });
  protected readonly recommendedNameKey = computed(() => seatViewNameKey(this.recommendation()));

  /** Whether this seat looks through or after a piece just now, which none of this is seen through. */
  protected readonly throughPiece = this.topDownLook.throughPiece;
  protected readonly looksDown = computed(() => looksDown(this.seen().view));

  /** Whether this seat is the master's, who says what the table recommends. */
  protected readonly recommends = computed(() => this.roles.isGameMaster());

  /** The table in view, whose recommendation the master writes here; null while there is none. */
  protected readonly tableInView = computed(() => {
    const table = this.tabletop.currentTableFields();
    return this.tabletop.tableSelecter.viewTable === table ? table : null;
  });

  /** Whether what belongs to the way in view is unfolded, which holds as the way changes. */
  protected readonly fineOpen = signal(false);

  constructor() {
    queueMicrotask(() => (this.panelService.title = this.t('feature.tabletop.seatView.title')));
  }

  /** Looks at every table one way from now on. */
  choose(view: SeatView): void {
    this.seatView.choose(view);
  }

  /**
   * Goes back to looking at each table by the view it recommends, and once this seat does, by its look from
   * above as well.
   */
  follow(): void {
    if (this.followsView()) this.seatView.follow();
    else this.seatView.followView();
  }

  /** Puts what this seat set for the way in view back to what that way comes with. */
  forgetFine(): void {
    this.seatView.forgetFine();
  }

  /** Takes one choice of how a table looked at from straight above is shown, or lets go of it. */
  chooseLook(key: TopDownLookKey, taken: boolean): void {
    this.seatView.chooseLook(key, taken);
  }

  /** Goes by what each table says of how it is shown from straight above, or by this seat's own look. */
  setFollowsLook(followsLook: boolean): void {
    this.seatView.setFollowsLook(followsLook);
  }

  /** Has the way in view hold only on the tables that recommend looking straight down, or on every table. */
  setOnlyWhereFlat(onlyThere: boolean): void {
    this.seatView.setOnlyWhereFlat(onlyThere);
  }

  /** Notes whether the finer settings have been unfolded or folded away. */
  protected fineToggled(event: Event): void {
    this.fineOpen.set((event.target as HTMLDetailsElement).open);
  }

  /** Whether the table is looked along corner on and without perspective. */
  get isometric(): boolean {
    return this.seen().isometric;
  }
  set isometric(value: boolean) {
    this.seatView.setIsometric(value);
  }

  /** Whether the flat table is drawn without perspective. */
  get orthographicProjection(): boolean {
    return this.tabletop.display().orthographicProjection;
  }
  set orthographicProjection(value: boolean) {
    this.seatView.setDisplay({ orthographicProjection: value });
  }

  /** Whether windows carry the button that turns them a quarter at a time. */
  get panelRotationEnabled(): boolean {
    return this.tabletop.display().panelRotationEnabled;
  }
  set panelRotationEnabled(value: boolean) {
    this.seatView.setDisplay({ panelRotationEnabled: value });
  }

  /**
   * Whether the flat table refuses to be panned, zoomed or turned on this client; it is neither
   * shared nor remembered.
   */
  get viewLocked(): boolean {
    return this.viewLock.locked();
  }
  set viewLocked(value: boolean) {
    this.viewLock.set(value);
  }
}
