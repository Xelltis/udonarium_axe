import { Injectable, signal } from '@angular/core';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';

/** Whose turn this reader's view glides to as it begins: everyone's, their own characters' alone, or none. */
export type TurnFocusSetting = 'all' | 'own' | 'none';

const TURN_FOCUS_ORDER: readonly TurnFocusSetting[] = ['all', 'own', 'none'];

/**
 * Whether this reader's view glides to the piece whose turn begins, and to the piece the game master
 * calls every view to.
 *
 * Ways of looking rather than rules of the room, so they are this browser's alone. Both are on until
 * the reader says otherwise: for every turn, as the master follows the pieces they move and a player
 * the fight as it goes round, and for the master's call, which is how the master asks the room to look.
 */
@Injectable({ providedIn: 'root' })
export class TurnFocusPreferenceService {
  readonly setting = signal<TurnFocusSetting>(storedSetting());
  /** Whether this reader's view goes to the piece the game master calls every view to. */
  readonly followsGathering = signal<boolean>(readLocal(STORAGE_KEYS.viewGather) !== 'off');

  /** Says whether this reader's view goes to the piece the game master calls every view to, writing the choice down. */
  setFollowsGathering(follows: boolean): void {
    this.followsGathering.set(follows);
    writeLocal(STORAGE_KEYS.viewGather, follows ? 'on' : 'off');
  }

  /** Moves the setting on through every turn, one's own alone and none, writing the choice down. */
  cycle(): void {
    const index = TURN_FOCUS_ORDER.indexOf(this.setting());
    this.set(TURN_FOCUS_ORDER[(index + 1) % TURN_FOCUS_ORDER.length]);
  }

  set(setting: TurnFocusSetting): void {
    this.setting.set(setting);
    writeLocal(STORAGE_KEYS.turnFocus, setting);
  }

  /**
   * Whether this reader is yet to be told the view goes to the piece whose turn begins, which they are
   * the first time it does, in this browser; answers so once, and no more after.
   */
  takeFirstTelling(): boolean {
    if (readLocal(STORAGE_KEYS.turnFocusTold) === '1') return false;
    writeLocal(STORAGE_KEYS.turnFocusTold, '1');
    return true;
  }
}

function storedSetting(): TurnFocusSetting {
  const stored = readLocal(STORAGE_KEYS.turnFocus);
  return TURN_FOCUS_ORDER.includes(stored as TurnFocusSetting) ? (stored as TurnFocusSetting) : 'all';
}
