import { computed, inject, Injectable, signal } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { TableEyeService } from '@axe/application/tabletop/table-eye.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { TopDownLookPreferenceService } from '@axe/application/ui/top-down-look-preference.service';
import {
  adviseTopDownLook,
  asksAboutTopDownAdvice,
  chosenTopDownLook,
  followsTopDownAdvice,
  PLAIN_TOP_DOWN_LOOK,
  sameTopDownLook,
  TopDownAdviceAnswer,
  topDownAdviceOf,
  TopDownLook,
  TopDownLookKey,
  withTopDownChoice,
  wordsOfTopDownLook,
} from '@axe/domain/tabletop/top-down-look';

/**
 * The one place that says how a table looked at from straight above is shown to this seat: whether it
 * is looked at so now, the look the seat chose or follows, and the look in effect, which is plain
 * whenever it is not.
 *
 * Looking straight down is the seat's view lying flat with no eye standing among the pieces and no
 * camera following one, as `TableEyeService` tells, which the first-person and third-person views
 * set; reading that rather than the views themselves keeps them out of what draws the table.
 */
@Injectable({ providedIn: 'root' })
export class TopDownLookService {
  private readonly tabletop = inject(TabletopService);
  private readonly eyes = inject(TableEyeService);
  private readonly preference = inject(TopDownLookPreferenceService);
  private readonly roles = inject(RolePermissionService);

  /** What this seat answered about the advice of each table, by the table, for as long as the page is open. */
  private readonly answers = signal<ReadonlyMap<string, TopDownAdviceAnswer>>(new Map());

  /** Whether this seat looks at the table from straight above now, with no eye among the pieces nor following one. */
  readonly lookingStraightDown = computed(
    () => this.tabletop.mode2d() && this.eyes.eye() === null && this.eyes.followed() === null
  );

  private readonly tableInView = computed(() => this.tabletop.currentTableVersion().identifier);

  /** The look the table in view advises, or null where it advises none. */
  readonly advice = computed<TopDownLook | null>(() => topDownAdviceOf(this.tabletop.currentTableVersion()), {
    equal: (a, b) => a === b || (!!a && !!b && sameTopDownLook(a, b)),
  });

  private readonly answerHere = computed(() => this.answers().get(this.tableInView()));

  /** Whether this seat follows the advice of the table in view, rather than its own look. */
  readonly followsAdvice = computed(() =>
    followsTopDownAdvice(this.preference.treatment(), this.advice(), this.answerHere())
  );

  /** The look this seat is shown by while it looks straight down: its own, or the advice it follows. */
  readonly chosen = computed(() => chosenTopDownLook(this.preference.own(), this.advice(), this.followsAdvice()), {
    equal: sameTopDownLook,
  });

  /** The look in effect now: the one chosen while this seat looks straight down, and the plain one otherwise. */
  readonly look = computed(() => (this.lookingStraightDown() ? this.chosen() : PLAIN_TOP_DOWN_LOOK), {
    equal: sameTopDownLook,
  });

  /** Whether the table is held with its north at the top of the screen now. */
  readonly northUp = computed(() => this.look().northUp);
  /** Whether the pieces are drawn without their pedestals and shadows now. */
  readonly bare = computed(() => this.look().bare);
  /** Whether the pieces' names and bars hang under them now. */
  readonly labelsBelow = computed(() => this.look().labelsBelow);

  /**
   * Whether this seat is to be asked to follow the advice of the table in view: it asks each time, has
   * not answered this advice, and would be shown the table otherwise by it.
   */
  readonly asksAboutAdvice = computed(() =>
    asksAboutTopDownAdvice(this.preference.treatment(), this.preference.own(), this.advice(), this.answerHere())
  );

  /**
   * Takes one choice of the look or lets go of it. While the seat follows the table's advice, it stops
   * following it on this table and keeps the look it was shown with this change as its own.
   */
  choose(key: TopDownLookKey, taken: boolean): void {
    const following = this.followsAdvice();
    const from = following ? this.chosen() : this.preference.own();
    if (following) this.answer(false);
    this.preference.setOwn(withTopDownChoice(from, key, taken));
  }

  /** Follows the advice of the table in view, whatever it comes to advise, until the page is opened again. */
  followAdviceHere(): void {
    this.answer(true);
  }

  /** Goes on by this seat's own look on the table in view, until the table advises otherwise. */
  declineAdviceHere(): void {
    this.answer(false);
  }

  /**
   * Has the table in view advise a look, or advise none for null; only the master may. A seat that
   * asks each time is not asked about advice it wrote itself, and follows it.
   */
  advise(look: TopDownLook | null): boolean {
    const table = this.tabletop.tableSelecter.viewTable;
    if (!table || !this.roles.isGameMaster()) return false;
    adviseTopDownLook(table, look);
    if (look !== null && this.preference.treatment() === 'ask') this.answer(true);
    return true;
  }

  private answer(follows: boolean): void {
    const advice = this.advice();
    const table = this.tableInView();
    const answers = new Map(this.answers());
    answers.set(table, { follows, advice: advice ? wordsOfTopDownLook(advice) : '' });
    this.answers.set(answers);
  }
}
