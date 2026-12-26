import { Injectable, signal } from '@angular/core';

/** The PDF files waiting for the panel of documents to take them in, taken out as the panel does. */
@Injectable({ providedIn: 'root' })
export class DocumentsInboxService {
  readonly dropped = signal<readonly File[]>([]);
}
