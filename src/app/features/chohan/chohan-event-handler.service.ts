import { DestroyRef, inject, Injectable } from '@angular/core';
import { ChohanService } from '@axe/application/chohan/chohan.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { CHOHAN_TABLE_IDENTIFIER } from '@axe/domain/chohan/chohan-table';

/**
 * Settles this seat's chō-han bet the moment the throw it was on is shown, whether the panel is open
 * or not, so that a seat that bet and closed the panel is paid all the same. Nothing is said in chat.
 */
@Injectable({ providedIn: 'root' })
export class ChohanEventHandlerService {
  private readonly destroyRef = inject(DestroyRef);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly chohan = inject(ChohanService);

  constructor() {
    this.objectChange.onObjectChangedForIdentifier(
      CHOHAN_TABLE_IDENTIFIER,
      () => this.chohan.settleMine(),
      this.destroyRef
    );
  }
}
