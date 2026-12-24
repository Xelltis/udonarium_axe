import { computed, effect, inject, Injectable } from '@angular/core';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { StrayEyesService } from '@axe/application/tabletop/stray-eyes.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { readRunBands, readRunFight, readRunStanding } from '@axe/domain/adventure/run-records';
import { GameCharacter } from '@axe/domain/character/game-character';
import { FEET_A_CELL } from '@axe/domain/rules5e/battle-ground';
import { cellCenterOf, cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import type { StrayEye } from '@axe/domain/tabletop/vision-scene/stray-eyes';

/**
 * Has the table seen by the eyes the spells of the party left somewhere (see `StandingSpell.eye`) as by those of who
 * cast them, for as long as the spells stand.
 */
@Injectable({ providedIn: 'root' })
export class SpellEyesService {
  private readonly adventure = inject(AdventureRunService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly store = inject(ObjectStore);
  private readonly stray = inject(StrayEyesService);

  private readonly eyes = computed<readonly StrayEye[]>(() => {
    const run = this.adventure.run();
    const table = run?.table;
    if (!run || !table) return [];
    const standing = readRunFight(run.fight)?.standing ?? readRunStanding(run.standing);
    const watching = standing.filter(({ eye, centre }) => eye && centre !== undefined);
    if (watching.length < 1) return [];
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    const foes = new Set(readRunBands(run.bands).flatMap(({ pieces }) => pieces));
    const pieces = this.store.getObjects<GameCharacter>(GameCharacter);
    const grid = cellGridOf(table.width, table.height, table.gridSize, table.gridType);
    return watching.flatMap(({ spell, from, centre = 0, eye }) => {
      const piece = pieces.find(({ sceneKey }) => sceneKey === from && !foes.has(sceneKey));
      const darkPx = ((eye?.dark ?? 0) / FEET_A_CELL) * grid.sizePx;
      return piece ? [{ id: spell, of: piece.identifier, ...cellCenterOf(grid, centre), darkPx }] : [];
    });
  });

  constructor() {
    effect(() => this.stray.put(this.eyes()));
  }
}
