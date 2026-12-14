const STORAGE_KEY = 'udonarium-axe.voice-call-room';

/**
 * The room this tab was last in the voice call of, so that a reload back into that room can offer the
 * call again; empty where there is none.
 *
 * It lives in session storage, so it lasts for the tab and is not shared with other tabs. Where
 * storage is unavailable nothing is kept and nothing is thrown, and nothing is offered after a reload.
 */
export function readVoiceCallRoom(): string {
  try {
    return sessionStorage.getItem(STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

/** Notes the room this tab is in the voice call of, or forgets it given an empty one. */
export function writeVoiceCallRoom(room: string): void {
  try {
    if (room) sessionStorage.setItem(STORAGE_KEY, room);
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    return;
  }
}
