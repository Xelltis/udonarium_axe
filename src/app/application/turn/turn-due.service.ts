import { computed, DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { readTurnHours, turnDueAt, type TurnLeft, turnLeft } from '@axe/domain/tabletop/turn-due';
import { TurnState } from '@axe/domain/tabletop/turn-state';

/** How often it is weighed again how much is left, in milliseconds. */
const WEIGH_MS = 20_000;

/**
 * How long a turn is given, for a table played over days, and how much of the one being taken is left. Nothing happens
 * by itself as it runs out: a turn is only told to be late, and whoever runs the table decides what comes of it.
 */
@Injectable({ providedIn: 'root' })
export class TurnDueService {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly turnOrder = inject(TurnOrderService);
  private readonly now = signal(Date.now());

  /** How many hours each turn of the room is given; none for as long as it takes. */
  readonly hours = computed(() => {
    this.objectChange.versionOf('TurnState')();
    return readTurnHours(TurnState.instance.turnHours);
  });
  /** When the turn being taken is to be over, or null where it has no end. */
  readonly dueAt = computed(() => {
    const { currentIdentifier } = this.turnOrder.progress();
    this.objectChange.versionOf('TurnState')();
    return turnDueAt(TurnState.instance.turnStart, currentIdentifier, this.hours());
  });
  readonly left = computed<TurnLeft | null>(() => {
    const dueAt = this.dueAt();
    return dueAt === null ? null : turnLeft(dueAt, Math.max(this.now(), 0));
  });
  readonly isLate = computed(() => this.left()?.isOver === true);

  constructor() {
    let weighing: ReturnType<typeof setInterval> | null = null;
    const stop = () => {
      if (weighing !== null) clearInterval(weighing);
      weighing = null;
    };
    effect(() => {
      const isWeighed = this.dueAt() !== null;
      stop();
      if (!isWeighed) return;
      this.now.set(Date.now());
      weighing = setInterval(() => this.now.set(Date.now()), WEIGH_MS);
    });
    inject(DestroyRef).onDestroy(stop);
  }

  /** Gives each turn so many hours, or none; nothing from a reader who may not take turns. */
  give(hours: number): void {
    if (this.turnOrder.canTakeTurns) TurnState.instance.turnHours = readTurnHours(hours);
  }
}
