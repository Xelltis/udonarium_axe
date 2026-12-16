import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { readRunBands, readRunOptions, RUN_PACES, type RunPace } from '@axe/domain/adventure/run-records';
import { actsByItself } from '@axe/domain/adventure/turn-hand';
import { GameCharacter } from '@axe/domain/character/game-character';
import { TableToolDirective } from '@axe/ui/directives/table-tool.directive';
import { Z_TABLE_BANDS } from '@axe/ui/z-layers';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The band at the foot of the table while somebody in a fight moves by themselves: whose turn it is, how
 * fast it goes, and what stops it. It stands where the band of a move does, which is for a turn a hand
 * plays, and goes as that comes round.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'fight-pace-band',
  templateUrl: './fight-pace-band.component.html',
  host: { class: 'contents' },
  imports: [TableToolDirective, TranslocoModule],
})
export class FightPaceBandComponent {
  private readonly adventure = inject(AdventureRunService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly store = inject(ObjectStore);
  private readonly turns = inject(TurnOrderService);
  private readonly vision = inject(VisionService);

  protected readonly zIndex = Z_TABLE_BANDS;
  protected readonly paces = RUN_PACES;

  protected readonly isPaused = computed(() => this.adventure.run()?.isPaused ?? false);
  protected readonly pace = computed(() => readRunOptions(this.adventure.run()?.options ?? '').pace);

  /** Whoever moves by themselves now, their name left out where this reader is not to know of them; null for nobody. */
  protected readonly mover = computed<{ readonly name: string } | null>(() => {
    const run = this.adventure.run();
    if (!run?.fight) return null;
    this.objectChange.versionOf('TurnState')();
    const piece = this.store.get(this.turns.currentIdentifier);
    if (!(piece instanceof GameCharacter)) return null;
    this.objectChange.versionOf(piece.identifier)();
    const band = readRunBands(run.bands).find(({ pieces }) => pieces.includes(piece.sceneKey)) ?? null;
    if (!actsByItself({ piece, band })) return null;
    return { name: this.vision.mayBeNamed(piece) ? piece.name : '' };
  });

  protected setPace(pace: RunPace, event: Event): void {
    event.stopPropagation();
    const run = this.adventure.run();
    if (run && pace !== this.pace()) this.adventure.change(run, { pace });
  }

  protected pause(event: Event): void {
    event.stopPropagation();
    const run = this.adventure.run();
    if (run) this.adventure.pause(run, !run.isPaused);
  }
}
