import { computed, inject, Injectable, Signal } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Alarm } from '@axe/domain/alarm/alarm';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import type { SwitchTimer } from '@axe/domain/tabletop/board-switch/switch-nested-action';
import {
  MAX_SWITCH_TIMERS,
  SWITCH_TIMER_LINGER_MS,
  switchTimerEndsAt,
  switchTimerLeft,
  switchTimerRunner,
} from '@axe/domain/tabletop/board-switch/switch-timer';

/** Which switch started a countdown, and how, for what it holds to be done as the press would have. */
export interface SwitchTimerMark {
  /** The switch the countdown is written in. */
  readonly switchIdentifier: string;
  /** Where the countdown stands in the switch (see `switchActionPath`). */
  readonly path: string;
  /** The piece that pressed the switch, empty where its presser spoke as themselves. */
  readonly presser: string;
  /** Whether the master was trying the switch out. */
  readonly trial: boolean;
}

/**
 * The countdowns switches start: each is an alarm of the room marked with the switch, so a version
 * that does not know of them shows one as an alarm that pops up when it runs out. A room runs
 * {@link MAX_SWITCH_TIMERS} at once at most, and one that ran out a while ago is cleared away as the
 * next starts.
 */
@Injectable({ providedIn: 'root' })
export class SwitchTimerService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);

  /** The switches' countdowns standing in the room, those run out included, read as a signal. */
  readonly timers: Signal<readonly Alarm[]> = computed(() => {
    this.objectChange.collectionOf(Alarm.aliasName)();
    return this.objectStore.getObjects<Alarm>(Alarm).filter((alarm) => alarm.isSwitchTimer);
  });

  /**
   * Starts a countdown for the room or for the presser and the masters, under a title, answering
   * whether it started: none does while the room already runs as many as it may.
   */
  start(action: SwitchTimer, title: string, mark: SwitchTimerMark): boolean {
    const now = Date.now();
    this.clearAway(now);
    if (this.timers().filter((alarm) => switchTimerLeft(alarm, now) > 0).length >= MAX_SWITCH_TIMERS) return false;
    const alarm = new Alarm();
    alarm.switchIdentifier = mark.switchIdentifier;
    alarm.switchPath = mark.path;
    alarm.switchPresser = mark.presser;
    alarm.switchTrial = mark.trial;
    alarm.makeAlarm(action.seconds, title, this.audienceOf(action), PeerCursor.myCursor.peerId, '', false, true);
    alarm.initialize();
    return true;
  }

  /** Stops every countdown going under a title, so what they hold is not done; a blank title stops none. */
  stop(title: string): void {
    const named = title.trim();
    if (named.length < 1) return;
    for (const alarm of this.timers()) if (alarm.alarmTitle === named) alarm.destroy();
  }

  /** The seat that does what a countdown holds when it runs out, as the room stands now (see `switchTimerRunner`). */
  runnerOf(alarm: Alarm): string | null {
    const seats = PeerCursor.linkedCursors().map((cursor) => ({
      peerId: cursor.peerId,
      gameMaster: cursor.isGameMaster,
    }));
    return switchTimerRunner(alarm.alarmPeerId, seats);
  }

  /** The seats a countdown is shown to: every seat in the room, or the presser's and the masters'. */
  private audienceOf(action: SwitchTimer): string[] {
    const mine = PeerCursor.myCursor.peerId;
    const seats = PeerCursor.linkedCursors().filter(
      (cursor) => action.audience === 'all' || cursor.isGameMaster || cursor.peerId === mine
    );
    return [...new Set([mine, ...seats.map((cursor) => cursor.peerId)])];
  }

  /** Clears away the countdowns that ran out longer ago than one is left standing. */
  private clearAway(now: number): void {
    for (const alarm of this.timers()) {
      if (switchTimerEndsAt(alarm) + SWITCH_TIMER_LINGER_MS < now) alarm.destroy();
    }
  }
}
