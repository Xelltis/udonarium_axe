import { SyncObject, SyncVar } from '@axe/core/sync/decorator';
import { GameObject } from '@axe/core/sync/game-object';

/** How a thing somebody would rather not meet is treated: left out altogether, or told without being shown. */
export const LINE_TREATMENTS = ['avoid', 'veil'] as const;
export type LineTreatment = (typeof LINE_TREATMENTS)[number];

/** As many letters as one line may have. */
export const MAX_LINE_WORDS = 80;

/**
 * One thing the table agreed to leave out or to pass over lightly. It names nobody: who wrote it is kept nowhere in it,
 * so that writing one asks for no reason and no explanation.
 */
@SyncObject('safety-line')
export class SafetyLine extends GameObject {
  @SyncVar() words: string = '';
  @SyncVar() treatment: string = 'avoid';

  get treated(): LineTreatment {
    return this.treatment === 'veil' ? 'veil' : 'avoid';
  }
}

/** The lines by their words, so that the order they stand in tells nothing of who wrote which when. */
export function linesByWords(lines: readonly SafetyLine[]): SafetyLine[] {
  return [...lines].sort((a, b) => a.words.localeCompare(b.words) || a.identifier.localeCompare(b.identifier));
}
