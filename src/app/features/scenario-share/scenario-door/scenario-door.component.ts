import { NgClass } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ScenarioDoorService } from '@axe/application/scenario-share/scenario-door.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { LocalModePreferenceService } from '@axe/application/ui/local-mode-preference.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { WIDGET_SCENARIO_STEPS } from '@axe/application/ui/widget-place';
import { formatSnapshotByteSize } from '@axe/core/util/snapshot-format';
import { siteOf } from '@axe/domain/scenario-share/scenario-link';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { RoomRestoreOfferService } from '@axe/features/room-archive/room-restore-banner/room-restore-offer.service';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import { topMiddleFallback, WidgetPlaceDirective } from '@axe/ui/directives/widget-place.directive';
import { TranslocoModule } from '@jsverse/transloco';

/** What a game master does first with a scenario started, in order. */
const FIRST_STEPS = ['read', 'room', 'scenes'] as const;
type ScenarioStep = (typeof FIRST_STEPS)[number];

const MINUTES_OF_HOUR = 60;
/** How far down the first steps stand until they are moved, in px: clear of the toolbar. */
const BELOW_TOOLBAR = 64;

const SOLID_BUTTON =
  'rounded-ui-sm bg-ui-accent-solid m-0 min-h-10 cursor-pointer border border-solid border-transparent px-4 text-[14px] font-semibold text-white hover:opacity-85 hover:shadow-none disabled:cursor-not-allowed disabled:opacity-50';
const PLAIN_BUTTON =
  'border-ui-border-input bg-ui-input text-ui-text hover:bg-ui-hover rounded-ui-sm m-0 min-h-10 cursor-pointer border border-solid px-4 text-[14px] hover:shadow-none disabled:cursor-not-allowed disabled:opacity-50';

/**
 * The door of a scenario: where it would be fetched from, its cover once it is, and, once it is set out, the first
 * steps of the one who runs it, over the top of the table until they are put away.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'scenario-door',
  templateUrl: './scenario-door.component.html',
  imports: [DraggableDirective, NgClass, TranslocoModule, WidgetPlaceDirective],
})
export class ScenarioDoorComponent {
  protected readonly door = inject(ScenarioDoorService);
  private readonly panels = inject(RoomPanelService);
  private readonly modals = inject(ModalService);
  private readonly confirm = inject(ConfirmService);
  private readonly localMode = inject(LocalModePreferenceService);
  private readonly restoreOffer = inject(RoomRestoreOfferService);
  private readonly t = inject(TRANSLATE_FN);

  protected readonly isCompact = inject(ViewportService).isCompact;
  protected readonly widgetName = WIDGET_SCENARIO_STEPS;
  protected readonly fallback = topMiddleFallback(BELOW_TOOLBAR);
  protected readonly steps = FIRST_STEPS;
  protected readonly solid = SOLID_BUTTON;
  protected readonly plain = PLAIN_BUTTON;
  private readonly taken = signal<ReadonlySet<ScenarioStep>>(new Set());

  protected readonly site = computed(() => {
    const state = this.door.state();
    return state?.at === 'asked' || state?.at === 'fetching' ? siteOf(state.link.url) : '';
  });
  /** How much is to be fetched, as the link says; empty where it says nothing. */
  protected readonly size = computed(() => {
    const state = this.door.state();
    if (state?.at !== 'asked' && state?.at !== 'fetching') return '';
    return state.link.size === null ? '' : formatSnapshotByteSize(state.link.size);
  });
  protected readonly received = computed(() => {
    const state = this.door.state();
    return state?.at === 'fetching' ? formatSnapshotByteSize(state.received) : '';
  });
  /** What is shown on the cover, from the time it is fetched until the room is set out. */
  protected readonly scenario = computed(() => {
    const state = this.door.state();
    return state?.at === 'cover' || state?.at === 'starting' ? state.scenario : null;
  });
  protected readonly isStarting = computed(() => this.door.state()?.at === 'starting');
  protected readonly problem = computed(() => {
    const state = this.door.state();
    return state?.at === 'failed' ? state.problem : null;
  });
  protected readonly coverUrl = signal('');

  protected readonly facts = computed(() => {
    const about = this.scenario()?.about;
    if (!about) return [];
    const { players, minutes } = about;
    const facts = [
      { id: 'players', words: players ? this.counted('people', players.min, players.max) : '' },
      { id: 'time', words: minutes ? this.timeWords(minutes.min, minutes.max) : '' },
      { id: 'system', words: about.system },
      { id: 'author', words: about.author },
      { id: 'warnings', words: about.warnings },
      { id: 'terms', words: about.terms },
    ];
    return facts.filter(({ words }) => words !== '');
  });

  constructor() {
    effect((onCleanup) => {
      const cover = this.scenario()?.cover;
      const url = cover ? URL.createObjectURL(cover) : '';
      untracked(() => this.coverUrl.set(url));
      if (url) onCleanup(() => URL.revokeObjectURL(url));
    });
    effect(() => {
      if (!this.door.started()) return;
      untracked(() => this.restoreOffer.dismiss());
    });
    effect(() => {
      if (!this.door.started() || !this.door.inRoom()) return;
      untracked(() => {
        if (this.isTaken('room')) return;
        this.take('room');
        this.panels.show('peerMenu');
      });
    });
  }

  protected isTaken(step: ScenarioStep): boolean {
    return this.taken().has(step);
  }

  /** Goes to where a step is done. The room is made in the lobby, or its way in is shown where the seat plays offline. */
  protected go(step: ScenarioStep): void {
    if (step === 'read') this.panels.show('scenarioText');
    if (step === 'scenes') this.panels.show('boardScene');
    if (step !== 'room') return this.take(step);
    if (this.door.inRoom() || this.localMode.enabled()) this.panels.show('peerMenu');
    else {
      void this.modals.openLazy(
        () => import('@axe/features/lobby/lobby/lobby.component').then((loaded) => loaded.LobbyComponent),
        { title: this.t('feature.lobby.lobby.title'), width: 700, height: 400, left: 0, top: 400 }
      );
    }
  }

  protected async putBack(): Promise<void> {
    const sure = await this.confirm.ask({
      title: this.t('feature.scenarioShare.putBack'),
      message: this.t('feature.scenarioShare.putBackAsk'),
      okLabel: this.t('feature.scenarioShare.putBack'),
    });
    if (sure) await this.door.putBack();
  }

  private take(step: ScenarioStep): void {
    this.taken.update((taken) => new Set([...taken, step]));
  }

  private timeWords(min: number, max: number): string {
    if (min < MINUTES_OF_HOUR) return this.counted('minutes', min, max);
    const hours = (minutes: number): number => Math.round((minutes / MINUTES_OF_HOUR) * 2) / 2;
    return this.counted('hours', hours(min), hours(max));
  }

  private counted(unit: 'people' | 'hours' | 'minutes', min: number, max: number): string {
    const count = min === max ? `${min}` : this.t('feature.scenarioShare.span', { min, max });
    return this.t(`feature.scenarioShare.${unit}`, { count });
  }
}
