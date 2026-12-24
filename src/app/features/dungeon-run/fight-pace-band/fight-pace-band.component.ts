import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { readRunOptions, RUN_PACES, type RunPace } from '@axe/domain/adventure/run-records';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DroppedWeaponMarksComponent } from '@axe/features/dungeon-run/dropped-weapon-marks/dropped-weapon-marks.component';
import { SensedMarksComponent } from '@axe/features/dungeon-run/sensed-marks/sensed-marks.component';
import { StandingMarksComponent } from '@axe/features/dungeon-run/standing-marks/standing-marks.component';
import { FootBandDirective } from '@axe/ui/directives/foot-band.directive';
import { TableToolDirective } from '@axe/ui/directives/table-tool.directive';
import { Z_TABLE_BANDS } from '@axe/ui/z-layers';
import { TranslocoModule } from '@jsverse/transloco';

/** Whoever's turn goes by itself, or anybody's while the fight is held. */
interface Mover {
  /** What they are called, or nothing where this reader is not to know of them. */
  readonly name: string;
  /** Their piece, where this seat may take its turns in hand. */
  readonly mayTake: GameCharacter | null;
}

/**
 * The band at the foot of the table while somebody in a fight moves by themselves: whose turn it is, what
 * takes it in hand, and, for whoever leads, how fast it goes and what stops it. It stands where the band of
 * a turn a hand plays does, and goes as that comes round, but for a fight held, which is gone on with here
 * whoever's turn it is. The weapons pulled out of hands that lie on the board are marked where they are drawn
 * (`DroppedWeaponMarksComponent`) the whole fight through.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'fight-pace-band',
  templateUrl: './fight-pace-band.component.html',
  host: { class: 'contents' },
  imports: [
    DroppedWeaponMarksComponent,
    SensedMarksComponent,
    StandingMarksComponent,
    FootBandDirective,
    TableToolDirective,
    TranslocoModule,
  ],
})
export class FightPaceBandComponent {
  private readonly adventure = inject(AdventureRunService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly store = inject(ObjectStore);
  private readonly turns = inject(TurnOrderService);
  private readonly vision = inject(VisionService);

  protected readonly zIndex = Z_TABLE_BANDS;
  protected readonly paces = RUN_PACES;

  /** Whether this seat says how the fight goes on. */
  protected readonly leads = this.adventure.leadsFight;
  protected readonly isPaused = computed(() => this.adventure.run()?.isPaused ?? false);
  protected readonly pace = computed(() => readRunOptions(this.adventure.run()?.options ?? '').pace);

  /** Whoever moves by themselves now; null where nobody does, and for a seat with nothing to say about it. */
  protected readonly mover = computed<Mover | null>(() => {
    const run = this.adventure.run();
    if (!run?.fight) return null;
    if (run.isPaused) return this.leads() ? { name: '', mayTake: null } : null;
    this.objectChange.versionOf('TurnState')();
    const piece = this.store.get(this.turns.currentIdentifier);
    if (!(piece instanceof GameCharacter)) return null;
    this.objectChange.versionOf(piece.identifier)();
    if (!this.adventure.goesByItself(piece)) return null;
    const mayTake = this.adventure.handOn(piece) && this.adventure.mayPlay(piece) ? piece : null;
    if (!this.leads() && !mayTake) return null;
    return { name: this.vision.mayBeNamed(piece) ? piece.name : '', mayTake };
  });

  protected take(piece: GameCharacter, event: Event): void {
    event.stopPropagation();
    this.adventure.setActsByItself(piece, false);
  }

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
