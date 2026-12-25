import { DestroyRef, inject, Injectable } from '@angular/core';
import { pdfDropped$ } from '@axe/core/event/domain-events';
import { DocumentsInboxService } from '@axe/features/documents/documents-inbox.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';

/** Opens a PDF dropped on the table in the panel of documents, which is fetched with it. */
@Injectable({ providedIn: 'root' })
export class DocumentsEventHandlerService {
  constructor() {
    const inbox = inject(DocumentsInboxService);
    const panels = inject(RoomPanelService);
    pdfDropped$.subscribe(({ file }) => {
      inbox.dropped.update((files) => [...files, file]);
      panels.show('documents');
    }, inject(DestroyRef));
  }
}
