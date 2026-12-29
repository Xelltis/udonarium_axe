import { computed, inject, Injectable, signal } from '@angular/core';
import { HandoutService } from '@axe/application/handout/handout.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { HandoutRole } from '@axe/domain/handout/handout-role';

/** The most roles whose opening is remembered, those opened last. */
const MOST_REMEMBERED = 200;

/** Which of the roles handed to this reader they have opened, kept in this browser, and the envelope of one they have not. */
@Injectable({ providedIn: 'root' })
export class SealedHandoutsService {
  private readonly handouts = inject(HandoutService);
  private readonly modals = inject(ModalService);
  private readonly objectStore = inject(ObjectStore);
  private readonly opened = signal<Readonly<Record<string, number>>>(readOpened());

  /** The roles handed to this reader and not opened since. */
  readonly waiting = computed(() => this.handouts.mine().filter((role) => !this.isOpened(role)), {
    equal: () => false,
  });

  isOpened(role: HandoutRole): boolean {
    return this.opened()[role.identifier] === Number(role.dealtAt);
  }

  /** Has whatever goes by what waits look at it once more. */
  lookAgain(): void {
    this.opened.update((opened) => ({ ...opened }));
  }

  /** Shows the envelope of a role, and settles once it is put away. */
  async show(identifier: string): Promise<void> {
    await this.modals.openLazy<null>(
      () =>
        import('@axe/features/handout/handout-envelope/handout-envelope.component').then(
          (m) => m.HandoutEnvelopeComponent
        ),
      { role: identifier, onOpened: () => this.noteOpened(identifier) }
    );
  }

  /** Remembers a role as opened, once its reader has it before them. */
  noteOpened(identifier: string): void {
    const role = this.objectStore.get(identifier);
    if (!(role instanceof HandoutRole)) return;
    const { [identifier]: _, ...others } = this.opened();
    const kept = Object.entries(others).slice(1 - MOST_REMEMBERED);
    this.opened.set({ ...Object.fromEntries(kept), [identifier]: Number(role.dealtAt) });
    writeLocal(STORAGE_KEYS.handoutsOpened, JSON.stringify(this.opened()));
  }
}

function readOpened(): Record<string, number> {
  try {
    const read = JSON.parse(readLocal(STORAGE_KEYS.handoutsOpened) ?? '{}') as unknown;
    if (typeof read !== 'object' || read === null) return {};
    return Object.fromEntries(
      Object.entries(read).filter((entry): entry is [string, number] => typeof entry[1] === 'number')
    );
  } catch {
    return {};
  }
}
