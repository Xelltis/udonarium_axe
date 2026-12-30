import { computed, DestroyRef, inject, Injectable, Injector, signal } from '@angular/core';
import type { TableHistoryEngine } from '@axe/application/tabletop/history/table-history-engine';
import type { GameObject } from '@axe/core/sync/game-object';
import type { StepDirection } from '@axe/core/sync/object-journal';
import { trackLazyLoad } from '@axe/core/util/lazy-loads';

/** An action going on by itself, as a piece walking, until it is ended; see {@link TableHistoryService.follow}. */
export interface FollowedAction {
  /** Runs work as part of it, whatever the work changes. */
  include<T>(work: () => T): T;
  /** Ends it. Nothing more is kept, however often it is ended. */
  end(): void;
}

const UNKEPT: FollowedAction = { include: (work) => work(), end: () => undefined };

/**
 * Keeps what this seat does to the table, so it can be taken back and made again.
 *
 * Whatever a person does by hand is kept without anybody asking: a press until it is let go of, a key,
 * an edit of a field (`TableHandWatch`). Work that comes of it later, once the hand is long gone, is
 * said to be an action with {@link record}. What the rules of play, the AI and other seats do is not
 * kept, and what must not go back with a hand's doing is kept out with {@link quietly}; dice, coins and
 * shuffles keep themselves out (`GameObject.unwatched`).
 *
 * What keeps the actions is fetched once the app has started; until then they are done and not kept.
 */
@Injectable({ providedIn: 'root' })
export class TableHistoryService {
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly engine = signal<TableHistoryEngine | null>(null);
  private fetching: Promise<void> | null = null;

  /** What taking back the last action would undo, as it is named to the reader, or null for nothing. */
  readonly nextUndo = computed(() => this.engine()?.nextUndo() ?? null);
  /** What making again the action last taken back would do, or null for nothing. */
  readonly nextRedo = computed(() => this.engine()?.nextRedo() ?? null);

  /** Fetches what keeps the actions, once; one that cannot be fetched is fetched again when next asked for. */
  start(): Promise<void> {
    if (this.engine()) return Promise.resolve();
    return (this.fetching ??= trackLazyLoad(import('@axe/application/tabletop/history/table-history-engine')).then(
      (loaded) => {
        if (!this.destroyRef.destroyed) this.engine.set(this.injector.get(loaded.TableHistoryEngine));
      },
      () => {
        this.fetching = null;
      }
    ));
  }

  /** Runs work as one action of this seat's, or as part of what its hand is doing now. */
  record<T>(work: () => T): T {
    const engine = this.engine();
    return engine ? engine.record(work) : work();
  }

  /** Runs work as an action of its own, though another brought it about, as a trap does its harm as a piece is moved. */
  recordApart<T>(work: () => T): T {
    const engine = this.engine();
    return engine ? engine.recordApart(work) : work();
  }

  /** Runs work that is not to be taken back, whatever the hand is doing meanwhile. */
  quietly<T>(work: () => T): T {
    const engine = this.engine();
    return engine ? engine.quietly(work) : work();
  }

  /**
   * Runs work that puts in order by itself what was done before it, as a bench closing up its row once a
   * piece has left it. It is no action of its own: those that led to it count what it did as their doing,
   * so that they can still be taken back.
   */
  tidy(work: () => void): void {
    const engine = this.engine();
    if (engine) engine.tidy(work);
    else work();
  }

  /**
   * Starts keeping what becomes of a thing, or of several, as an action of its own that goes on by itself, as
   * a piece walking does, however much the hand does meanwhile. Not to be taken back, as {@link quietly} has it,
   * where it is started in work that is not.
   *
   * Taken back while it goes on, it is first waited for, so that all of it goes back. `callOff` is called then
   * to have it end sooner: at once where nothing moves just now, as pieces walked by keys do not between
   * steps, and otherwise as soon as it can stop.
   */
  follow(followed: GameObject | readonly GameObject[], callOff?: () => void): FollowedAction {
    return this.engine()?.follow([followed].flat(), callOff) ?? UNKEPT;
  }

  /**
   * What takes back the action being kept now, however much is done after it, for a notice that tells of
   * it to offer; null where none is being kept.
   */
  takingBack(): (() => void) | null {
    return this.engine()?.takingBack() ?? null;
  }

  /**
   * Has `heard` told each time the action being kept now is taken back or made again, for what keeps count of
   * what it did to follow. Nothing is told where none is being kept.
   */
  whenReverted(heard: (direction: StepDirection) => void): void {
    this.engine()?.whenReverted(heard);
  }

  /**
   * Takes back the last action this seat began that has not been, and tells the reader how that went. One that
   * still goes on is taken back as soon as it has ended; see {@link follow}.
   */
  undo(): void {
    this.engine()?.revert('undo');
  }

  /** Makes the action last taken back again, and tells the reader how that went. */
  redo(): void {
    this.engine()?.revert('redo');
  }
}
