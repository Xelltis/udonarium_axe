import { Injectable, signal } from '@angular/core';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';

@Injectable({ providedIn: 'root' })
export class FirstPersonPreferenceService {
  readonly piece = signal<string>(stored());

  choose(piece: string): void {
    const chosen = typeof piece === 'string' ? piece.trim() : '';
    this.piece.set(chosen);
    writeLocal(STORAGE_KEYS.firstPersonPiece, chosen || null);
  }

  forget(): void {
    this.choose('');
  }

  /**
   * Whether this screen keeps looking where it was turned to as its piece walks and turns, rather than
   * looking ahead again at each step: off unless this device was told otherwise.
   */
  readonly keepLook = signal<boolean>(readLocal(STORAGE_KEYS.firstPersonKeepLook) === '1');

  /** Keeps the look as the piece walks, or lets each step look ahead again, remembered on this device. */
  setKeepLook(on: boolean): void {
    this.keepLook.set(on);
    writeLocal(STORAGE_KEYS.firstPersonKeepLook, on ? '1' : null);
  }
}

function stored(): string {
  const held = readLocal(STORAGE_KEYS.firstPersonPiece);
  return typeof held === 'string' ? held.trim() : '';
}
