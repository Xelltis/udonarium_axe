import { Injectable, signal } from '@angular/core';

/**
 * Which page the voice call's panel shows, kept apart from the panel so that what opens the panel
 * from elsewhere, as the voice shown in the chat's box does, can have it open on what is done to the
 * voice (see `VoiceEffectsComponent`), the panel open already or not. The panel goes back to the call
 * as it is closed.
 */
@Injectable({ providedIn: 'root' })
export class VoicePanelPageService {
  /** Whether the panel shows what is done to the voice in place of the call. */
  readonly effectsOpen = signal(false);
}
