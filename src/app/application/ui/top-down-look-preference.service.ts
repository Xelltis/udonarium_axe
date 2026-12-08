import { Injectable, signal } from '@angular/core';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import {
  asTopDownAdviceTreatment,
  DEFAULT_TOP_DOWN_ADVICE_TREATMENT,
  PLAIN_TOP_DOWN_LOOK,
  TopDownAdviceTreatment,
  TopDownLook,
  topDownLookOfWords,
  wordsOfTopDownLook,
} from '@axe/domain/tabletop/top-down-look';

/**
 * How this seat has a table looked at from straight above shown to it, and how it takes the advice
 * of the table it looks at.
 *
 * Kept in this browser apart from the display settings of a screen laid flat, which fall back on what
 * the table says without asking: these are this reader's own, whatever the table advises, and reach
 * no other seat. Anything that cannot be read back leaves the plain look and asking.
 */
@Injectable({ providedIn: 'root' })
export class TopDownLookPreferenceService {
  private readonly ownHeld = signal<TopDownLook>(storedLook());
  private readonly treatmentHeld = signal<TopDownAdviceTreatment>(storedTreatment());

  /** The look this seat chose for itself. */
  readonly own = this.ownHeld.asReadonly();
  /** How this seat takes the advice of the table it looks at. */
  readonly treatment = this.treatmentHeld.asReadonly();

  /** Chooses the look this seat is shown by, and writes it down in this browser. */
  setOwn(look: TopDownLook): void {
    this.ownHeld.set(look);
    writeLocal(STORAGE_KEYS.topDownLook, wordsOfTopDownLook(look));
  }

  /** Chooses how this seat takes a table's advice, and writes it down in this browser. */
  setTreatment(treatment: TopDownAdviceTreatment): void {
    this.treatmentHeld.set(treatment);
    writeLocal(STORAGE_KEYS.topDownAdvice, treatment);
  }

  /** Back to the plain look and asking, as a seat starts, leaving nothing written down. */
  forget(): void {
    this.ownHeld.set(PLAIN_TOP_DOWN_LOOK);
    this.treatmentHeld.set(DEFAULT_TOP_DOWN_ADVICE_TREATMENT);
    writeLocal(STORAGE_KEYS.topDownLook, null);
    writeLocal(STORAGE_KEYS.topDownAdvice, null);
  }
}

function storedLook(): TopDownLook {
  const words = readLocal(STORAGE_KEYS.topDownLook);
  return words ? topDownLookOfWords(words) : PLAIN_TOP_DOWN_LOOK;
}

function storedTreatment(): TopDownAdviceTreatment {
  return asTopDownAdviceTreatment(readLocal(STORAGE_KEYS.topDownAdvice)) ?? DEFAULT_TOP_DOWN_ADVICE_TREATMENT;
}
