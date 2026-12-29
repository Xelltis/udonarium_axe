import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from '@angular/core';
import { HandoutService } from '@axe/application/handout/handout.service';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { TextNote } from '@axe/domain/tabletop/text-note';
import { HandoutSheetComponent } from '@axe/features/handout/handout-sheet/handout-sheet.component';
import { SealedHandoutsService } from '@axe/features/handout/sealed-handouts.service';
import { TranslocoModule } from '@jsverse/transloco';

/** What was handed to the reader, and the notes on the table they may read, to be read on the phone alone. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'handheld-notes',
  templateUrl: './handheld-notes.component.html',
  imports: [HandoutSheetComponent, TranslocoModule],
})
export class HandheldNotesComponent {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly disclosure = inject(DisclosureService);
  protected readonly handouts = inject(HandoutService);
  private readonly sealed = inject(SealedHandoutsService);

  protected readonly notes = computed(() => {
    this.objectChange.trackMyCursor();
    this.objectChange.collectionOf(TextNote.aliasName)();
    return this.objectStore.getObjects(TextNote).flatMap((note) => {
      this.objectChange.versionOf(note.identifier)();
      if (!note.isVisibleOnTable || !this.disclosure.canView(note) || !`${note.text}`.trim()) return [];
      return [{ id: note.identifier, title: `${note.title}`, words: `${note.text}` }];
    });
  });

  constructor() {
    effect(() => {
      const unread = this.sealed.waiting();
      untracked(() => {
        for (const role of unread) this.sealed.noteOpened(role.identifier);
      });
    });
  }
}
