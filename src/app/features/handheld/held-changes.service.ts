import { inject, Injectable, signal } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { allowsOverResource } from '@axe/domain/character/over-resource';
import { DataElement } from '@axe/domain/data/data-element';
import { type HeldChange, readChanges, withChange } from '@axe/domain/handheld/held-changes';

/**
 * Changes the numbers of a piece from a phone. What is pressed while the phone is out of touch waits here, written down
 * so that it outlasts the page, and is added once, when the phone is back, to what the number has come to by then.
 */
@Injectable({ providedIn: 'root' })
export class HeldChangesService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly held = signal<readonly HeldChange[]>(readKept());
  readonly waiting = this.held.asReadonly();

  /** How much of a number is waiting to be added. */
  waitingOf(element: DataElement): number {
    return this.held().find((change) => change.element === element.identifier)?.by ?? 0;
  }

  change(element: DataElement, by: number, isInTouch: boolean): void {
    if (isInTouch) this.add(element, by);
    else this.keep(withChange(this.held(), element.identifier, by));
  }

  /** Adds all that waited. It is taken off the list first, so that nothing is ever added twice. */
  settle(): void {
    const changes = this.held();
    if (changes.length < 1) return;
    this.keep([]);
    for (const { element: identifier, by } of changes) {
      const element = this.objectStore.get(identifier);
      if (element instanceof DataElement) this.add(element, by);
    }
  }

  private add(element: DataElement, by: number): void {
    const now = Number(element.currentValue) || 0;
    const most = allowsOverResource(element) ? Infinity : Math.max(now, Number(element.value) || 0);
    const next = Math.min(most, Math.max(Math.min(now, 0), now + by));
    if (next === now) return;
    element.currentValue = next;
    this.objectChange.notifyChanged(element.identifier);
  }

  private keep(changes: readonly HeldChange[]): void {
    this.held.set(changes);
    writeLocal(STORAGE_KEYS.handheldChanges, JSON.stringify(changes));
  }
}

function readKept(): HeldChange[] {
  try {
    return readChanges(JSON.parse(readLocal(STORAGE_KEYS.handheldChanges) ?? '[]'));
  } catch {
    return [];
  }
}
