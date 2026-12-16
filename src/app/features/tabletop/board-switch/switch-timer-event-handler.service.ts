import { DestroyRef, inject, Injectable } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Alarm } from '@axe/domain/alarm/alarm';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { switchTimerLeft } from '@axe/domain/tabletop/board-switch/switch-timer';
import { tableRangeCentre } from '@axe/domain/ui/panel-dock';
import { SwitchPressService } from '@axe/features/tabletop/board-switch/switch-press.service';
import { SwitchTimerService } from '@axe/features/tabletop/board-switch/switch-timer.service';

/** The name the window of the switches' countdowns is held under, one at a time. */
export const SWITCH_TIMER_PANEL = 'switch-timers';

const PANEL_WIDTH = 240;
const PANEL_HEIGHT = 140;
const PANEL_TOP = 64;

/**
 * Keeps the switches' countdowns going on this seat. A countdown shown to this seat opens the window
 * of them as it starts, and the window closes once none shown here is left. As a countdown runs out
 * on the seat that does what it holds (see `SwitchTimerService.runnerOf`), it is taken away, which
 * closes it on every seat, and what it holds is done; on any other seat it waits to be taken away.
 */
@Injectable({ providedIn: 'root' })
export class SwitchTimerEventHandlerService {
  private readonly objectStore = inject(ObjectStore);
  private readonly timers = inject(SwitchTimerService);
  private readonly presses = inject(SwitchPressService);
  private readonly panels = inject(PanelService);
  private readonly dock = inject(PanelDockService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly waits = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly shown = new Set<string>();

  constructor() {
    const objectChange = inject(ObjectChangeService);
    const destroyRef = inject(DestroyRef);
    const heard = (event: { aliasName: string }) => {
      if (event.aliasName === Alarm.aliasName) this.follow();
    };
    objectChange.objectAdded$.subscribe(heard, destroyRef);
    objectChange.objectRemoved$.subscribe(heard, destroyRef);
    destroyRef.onDestroy(() => {
      for (const wait of this.waits.values()) clearTimeout(wait);
      this.waits.clear();
    });
  }

  /** Waits for each countdown standing to run out, lets go of those gone, and opens or closes the window. */
  private follow(): void {
    const now = Date.now();
    const standing = this.objectStore.getObjects<Alarm>(Alarm).filter((alarm) => alarm.isSwitchTimer);
    const ids = new Set(standing.map((alarm) => alarm.identifier));
    for (const [identifier, wait] of this.waits) {
      if (ids.has(identifier)) continue;
      clearTimeout(wait);
      this.waits.delete(identifier);
    }
    for (const identifier of this.shown) if (!ids.has(identifier)) this.shown.delete(identifier);

    let arrived = false;
    for (const alarm of standing) {
      if (!this.waits.has(alarm.identifier)) {
        this.waits.set(
          alarm.identifier,
          setTimeout(() => void this.runOut(alarm), switchTimerLeft(alarm, now))
        );
      }
      if (alarm.chkToMe() && !this.shown.has(alarm.identifier)) {
        this.shown.add(alarm.identifier);
        if (switchTimerLeft(alarm, now) > 0) arrived = true;
      }
    }
    if (arrived) this.open();
    if (this.shown.size < 1) this.panels.closeSingle(SWITCH_TIMER_PANEL);
  }

  /**
   * Takes the countdown away and does what it holds, on the seat that does it. One stopped is no longer
   * waited for (see `follow`).
   */
  private async runOut(alarm: Alarm): Promise<void> {
    this.waits.delete(alarm.identifier);
    if (this.timers.runnerOf(alarm) !== PeerCursor.myCursor?.peerId) return;
    alarm.destroy();
    await this.presses.runOut(alarm);
  }

  /** Opens the window of the countdowns near the top of the table, unless it stands open already. */
  private open(): void {
    if (this.panels.hasSingle(SWITCH_TIMER_PANEL)) return;
    const range = this.dock.tableRange();
    this.panels.openLazy(
      () =>
        import('@axe/features/tabletop/board-switch/switch-timer-window.component').then(
          (m) => m.SwitchTimerWindowComponent
        ),
      {
        title: this.t('feature.boardSwitch.timerPanel'),
        width: PANEL_WIDTH,
        height: PANEL_HEIGHT,
        left: Math.max(range.left, tableRangeCentre(range).x - PANEL_WIDTH / 2),
        top: range.top + PANEL_TOP,
        single: SWITCH_TIMER_PANEL,
      }
    );
  }
}
