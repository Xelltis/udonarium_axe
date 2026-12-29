import { afterNextRender, ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { HandheldSeatService } from '@axe/application/handheld/handheld-seat.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { HandheldHandComponent } from '@axe/features/handheld/handheld-hand/handheld-hand.component';
import { HandheldJoinService } from '@axe/features/handheld/handheld-join.service';
import { HandheldNotesComponent } from '@axe/features/handheld/handheld-notes/handheld-notes.component';
import { HandheldPaletteComponent } from '@axe/features/handheld/handheld-palette/handheld-palette.component';
import { HandheldPiecesComponent } from '@axe/features/handheld/handheld-pieces/handheld-pieces.component';
import { SealedHandoutsService } from '@axe/features/handout/sealed-handouts.service';
import { dismissLoadingScreen } from '@axe/infrastructure/ui/loading-screen';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';

const PAGES = [
  { id: 'pieces', icon: 'person' },
  { id: 'hand', icon: 'back_hand' },
  { id: 'palette', icon: 'casino' },
  { id: 'notes', icon: 'mail' },
] as const;
type HandheldPage = (typeof PAGES)[number]['id'];

/**
 * All a phone held at the table shows: the reader's own pieces, the cards in their hand, their palette, and what was
 * handed to them, one at a time over a row of large buttons in reach of a thumb. No table is drawn and nothing sounds.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'handheld-shell',
  templateUrl: './handheld-shell.component.html',
  imports: [
    HandheldHandComponent,
    HandheldNotesComponent,
    HandheldPaletteComponent,
    HandheldPiecesComponent,
    SafePipe,
    TranslocoModule,
  ],
  host: { class: 'bg-ui-panel text-ui-text fixed inset-0 z-200 flex flex-col' },
})
export class HandheldShellComponent {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly images = inject(ImageStorage);
  protected readonly seat = inject(HandheldSeatService);
  private readonly sealed = inject(SealedHandoutsService);
  protected readonly join = inject(HandheldJoinService);

  protected readonly pages = PAGES;
  protected readonly page = signal<HandheldPage>('pieces');
  /** Whether something was handed over that has not been looked at yet. */
  protected readonly hasNew = computed(() => this.sealed.waiting().length > 0);
  protected readonly why = computed(() => {
    const state = this.join.state();
    return state.at === 'away' ? state.why : null;
  });
  protected readonly me = computed(() => {
    this.objectChange.trackMyCursor();
    this.objectChange.fileVersion();
    const cursor = PeerCursor.myCursor;
    return { name: cursor.name, url: this.images.get(cursor.imageIdentifier)?.url ?? '' };
  });

  constructor() {
    afterNextRender(() => dismissLoadingScreen());
  }

  protected reload(): void {
    location.reload();
  }
}
