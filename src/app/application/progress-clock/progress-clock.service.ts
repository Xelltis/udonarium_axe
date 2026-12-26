import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ServerFeaturesService } from '@axe/application/lobby/server-features.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { WidgetVisibilityService } from '@axe/application/ui/widget-visibility.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { clamp } from '@axe/core/util/clamp';
import {
  CLOCK_COLORS,
  clockNamed,
  inClockOrder,
  MAX_CLOCK_NAME,
  MAX_CLOCK_SEGMENTS,
  MIN_CLOCK_SEGMENTS,
  ProgressClock,
} from '@axe/domain/progress-clock/progress-clock';

/** How long after the last of a run of moves by hand it is said in the chat, in milliseconds. */
export const CLOCK_SETTLES_MS = 1200;

/** What of a clock its game master sets. */
export type ClockSetting = Partial<
  Pick<ProgressClock, 'name' | 'segments' | 'color' | 'masterOnly' | 'openToPlayers' | 'announces'>
>;

/** The room's clocks of progress, as this seat sees them and may move them. */
@Injectable({ providedIn: 'root' })
export class ProgressClockService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly permission = inject(RolePermissionService);
  private readonly features = inject(ServerFeaturesService);
  private readonly chat = inject(ChatMessageService);
  private readonly widgets = inject(WidgetVisibilityService);
  private readonly snackbar = inject(SnackbarService);
  private readonly t = inject(TRANSLATE_FN);

  /** The clocks moved by hand and not yet said in the chat: where each stood, and what is to say it. */
  private readonly unsaid = new Map<string, { from: number; timer: ReturnType<typeof setTimeout> }>();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.unsaid.forEach(({ timer }) => clearTimeout(timer)));
  }

  /** Whether this seat makes clocks and sets them up, which only the game master does. */
  canEdit(): boolean {
    return this.permission.isGameMaster();
  }

  /** The clocks this seat is shown, in their order: every one to the game master, the rest those not kept to them. */
  readonly clocks = computed<readonly ProgressClock[]>(
    () => {
      this.objectChange.collectionOf('progress-clock')();
      const all = this.objectStore.getObjects(ProgressClock);
      for (const clock of all) this.objectChange.versionOf(clock.identifier)();
      return inClockOrder(all.filter((clock) => !clock.masterOnly || this.permission.canSeeHidden()));
    },
    { equal: () => false }
  );

  /** Whether the game master asked for the clocks while there are none, to make the first. */
  private readonly askedForEmpty = signal(false);

  /** Whether the clocks are on this screen: while there are any to see, or for the game master to make the first. */
  readonly isShown = computed(
    () => this.widgets.progressClocks() && (this.clocks().length > 0 || (this.canEdit() && this.askedForEmpty()))
  );

  /** Shows the clocks or puts them away; asked for by a seat with none to see that may make none, it says so. */
  toggleShown(): void {
    if (this.isShown()) {
      this.widgets.progressClocks.set(false);
      this.askedForEmpty.set(false);
      return;
    }
    this.widgets.progressClocks.set(true);
    this.askedForEmpty.set(this.canEdit());
    if (!this.isShown()) this.snackbar.show(this.t('feature.progressClock.none'));
  }

  /** Whether a clock can be kept to the game master here: a room server has to know not to hand it out. */
  mayKeepToMaster(): boolean {
    return this.features.supports('masterClocks');
  }

  /** Whether this seat may move a clock. */
  mayMove(clock: ProgressClock): boolean {
    return this.canEdit() || (clock.openToPlayers && !clock.masterOnly && this.permission.canEditTabletop());
  }

  /** Makes a clock after the others, coloured apart from the last. */
  add(name: string, segments: number): ProgressClock | null {
    if (!this.canEdit()) return null;
    const last = inClockOrder(this.objectStore.getObjects(ProgressClock)).at(-1);
    const clock = new ProgressClock();
    clock.name = name.trim().slice(0, MAX_CLOCK_NAME);
    clock.segments = clamp(Math.round(segments) || MIN_CLOCK_SEGMENTS, MIN_CLOCK_SEGMENTS, MAX_CLOCK_SEGMENTS);
    clock.order = (last?.order ?? 0) + 1;
    clock.color = CLOCK_COLORS[(CLOCK_COLORS.indexOf(last?.color as never) + 1) % CLOCK_COLORS.length];
    clock.initialize();
    return clock;
  }

  /** Sets a clock up afresh. Fewer segments than are filled leave it full. */
  set(clock: ProgressClock, to: ClockSetting): void {
    if (!this.canEdit()) return;
    const setting = { ...to };
    if (setting.name !== undefined) setting.name = setting.name.trim().slice(0, MAX_CLOCK_NAME);
    if (setting.masterOnly && !this.mayKeepToMaster()) delete setting.masterOnly;
    Object.assign(clock, setting);
    if (clock.filled > clock.size) clock.filled = clock.size;
    this.objectChange.notifyChanged(clock.identifier);
  }

  remove(clock: ProgressClock): void {
    if (this.canEdit()) clock.destroy();
  }

  /**
   * Fills so many more segments of a clock, or empties them where below nought, and says so in the chat where
   * the clock is to: never of one kept to the game master. A run of moves by hand is said once, as it settles;
   * a move made in one go is said at once, `atOnce`. A switch the game master set up moves it for whoever
   * pressed it, `trusted`.
   */
  move(clock: ProgressClock, by: number, options: { trusted?: boolean; atOnce?: boolean } = {}): void {
    if (!options.trusted && !this.mayMove(clock)) return;
    const from = clock.progress;
    const next = clamp(from + Math.trunc(by), 0, clock.size);
    if (next === from) return;
    clock.filled = next;
    this.objectChange.notifyChanged(clock.identifier);
    if (options.atOnce) this.say(clock);
    else this.sayOnceSettled(clock, from);
  }

  /** Says where a clock stands once nothing has moved it for a moment; nothing where it is back where it was. */
  private sayOnceSettled(clock: ProgressClock, from: number): void {
    const held = this.unsaid.get(clock.identifier);
    clearTimeout(held?.timer);
    const since = held?.from ?? from;
    const timer = setTimeout(() => {
      this.unsaid.delete(clock.identifier);
      if (this.objectStore.get(clock.identifier) === clock && clock.progress !== since) this.say(clock);
    }, CLOCK_SETTLES_MS);
    this.unsaid.set(clock.identifier, { from: since, timer });
  }

  private say(clock: ProgressClock): void {
    if (!clock.announces || clock.masterOnly) return;
    const { name, size, progress } = clock;
    const key = `feature.progressClock.${clock.isFull ? 'announceFull' : 'announce'}`;
    this.chat.sendSystemNotice('clock', encodeI18nMessage(key, { name, filled: progress, segments: size }));
  }

  /**
   * Moves the clock a switch names, for whoever pressed it; nothing where none this seat is shown goes by the
   * name. One kept to the game master moves only on their own press, as a room server hands it to no other seat.
   */
  moveNamed(name: string, by: number): void {
    const clock = clockNamed(this.clocks(), name);
    if (clock) this.move(clock, by, { trusted: true, atOnce: true });
  }
}
