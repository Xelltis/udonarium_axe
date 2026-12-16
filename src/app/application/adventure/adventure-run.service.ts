import { computed, inject, Injectable } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { GameObject } from '@axe/core/sync/game-object';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { changeRunOptions, type RunOptions } from '@axe/domain/adventure/run-records';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';

/** What keeps a seat from leading an adventure: a game master who is here to, or a board it may not change. */
export const LEAD_BARS = ['master', 'board'] as const;
export type LeadBar = (typeof LEAD_BARS)[number];

/**
 * The adventure the room is on, and what the one who leads it does to it. A game master leads where
 * there is one, and anybody who may change the board where there is none.
 */
@Injectable({ providedIn: 'root' })
export class AdventureRunService {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly permission = inject(RolePermissionService);

  /** The adventure the room is on, read again as it changes; null on none. */
  readonly run = computed(
    () => {
      this.objectChange.collectionOf(DungeonRun.aliasName)();
      const run = DungeonRun.current();
      if (run) this.objectChange.versionOf(run.identifier)();
      return run;
    },
    { equal: () => false }
  );

  private readonly isMasterHere = computed(() => {
    this.objectChange.networkVersion();
    this.objectChange.collectionOf(PeerCursor.aliasName)();
    return PeerCursor.linkedCursors().some((cursor) => {
      this.objectChange.versionOf(cursor.identifier)();
      return cursor.isGameMaster;
    });
  });

  /** What keeps this seat from leading an adventure, or null where nothing does. */
  readonly barred = computed((): LeadBar | null => {
    if (this.permission.isGameMaster()) return null;
    if (this.isMasterHere()) return 'master';
    return this.permission.canEditBoard() ? null : 'board';
  });

  /** Changes some of what was chosen for an adventure while it goes on. */
  change(run: DungeonRun, options: Partial<RunOptions>): void {
    if (this.barred()) return;
    GameObject.unwatched(() => (run.options = changeRunOptions(run.options, options)));
  }

  /** Stops everything that moves by itself, or lets it go on. */
  pause(run: DungeonRun, stops: boolean): void {
    if (this.barred()) return;
    GameObject.unwatched(() => (run.paused = stops ? '1' : ''));
  }
}
