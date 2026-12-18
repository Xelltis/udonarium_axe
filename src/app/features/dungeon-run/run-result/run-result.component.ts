import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { AdventureTallyService } from '@axe/application/adventure/adventure-tally.service';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { adventureZoneOf } from '@axe/domain/adventure/adventure-zone';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { readRunPouch } from '@axe/domain/adventure/run-pouch';
import { readMarks } from '@axe/domain/adventure/run-records';
import { hoursAndMinutes } from '@axe/domain/adventure/run-tally';
import { GameCharacter } from '@axe/domain/character/game-character';
import { piecesByKey } from '@axe/domain/scene/scene-cast';
import { RunAgainComponent } from '@axe/features/dungeon-run/run-again/run-again.component';
import { TableToolDirective } from '@axe/ui/directives/table-tool.directive';
import { Z_TABLE_BANDS } from '@axe/ui/z-layers';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * How an adventure ended, over the middle of every seat's table: where, what the party did, who of them still
 * stands, and what comes next. Put away on one seat it stays put away there, and the panel of the adventure
 * goes on offering what comes next.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'run-result',
  templateUrl: './run-result.component.html',
  imports: [RunAgainComponent, TableToolDirective, TranslocoModule],
  host: {
    class: 'table-inset-x table-inset-y pointer-events-none absolute flex items-center justify-center p-2',
    '[style.z-index]': 'layer',
    '(document:keydown.escape)': 'isShut.set(true)',
  },
})
export class RunResultComponent {
  private readonly adventure = inject(AdventureRunService);
  private readonly tallies = inject(AdventureTallyService);
  private readonly names = inject(PieceNameService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly store = inject(ObjectStore);

  protected readonly layer = Z_TABLE_BANDS;
  protected readonly isShut = signal(false);

  protected readonly result = computed(() => {
    const run = this.adventure.run();
    if (!run?.end) return null;
    const { foes, bosses, floors, ms } = this.tallies.now(run);
    return {
      end: run.end,
      zone: adventureZoneOf(run.zone).id,
      floor: run.floor,
      seed: run.seed,
      time: hoursAndMinutes(ms),
      counts: [
        { key: 'foes', count: foes },
        { key: 'bosses', count: bosses },
        { key: 'floors', count: floors },
        { key: 'gold', count: readRunPouch(run.pouch).gold },
      ],
    };
  });

  protected readonly party = computed(() => {
    const run = this.adventure.run();
    if (!run) return [];
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    const named = piecesByKey(this.store.getObjects<GameCharacter>(GameCharacter));
    return readMarks(run.heroes).flatMap((mark) => {
      const piece = named.get(mark);
      if (!piece) return [];
      this.objectChange.versionOf(piece.identifier)();
      const isUp = Number(rulesFieldOf(piece, 'hp')?.currentValue) > 0;
      return [{ mark, name: this.names.shown(piece), picture: piece.imageFile?.url ?? '', isUp }];
    });
  });
}
