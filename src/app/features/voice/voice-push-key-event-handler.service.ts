import { DOCUMENT } from '@angular/common';
import { DestroyRef, inject, Injectable } from '@angular/core';
import { VoiceCallService } from '@axe/application/voice/voice-call.service';
import { VoiceSettingsService } from '@axe/application/voice/voice-settings.service';
import { takesTypedText } from '@axe/core/input/typing-target';

/**
 * The key held to talk, while this reader is in the call and talks only while a key is held.
 *
 * It is heard after everything else on the page, so a part of the screen that answers the same key
 * for itself keeps it: the white board editor's key for its selection tool, which is the same V,
 * while the editor has the focus. A key typed into a field stays a letter, and one pressed with
 * Ctrl, Alt or Meta stays a shortcut. The voice stops going out as the key is let go, as the window
 * loses the focus, and as the page is hidden, since the key's release would not be heard then.
 */
@Injectable({ providedIn: 'root' })
export class VoicePushKeyEventHandlerService {
  private readonly call = inject(VoiceCallService);
  private readonly settings = inject(VoiceSettingsService).settings;
  private readonly document = inject(DOCUMENT);
  /** The key held that sends the voice out, by its code, or null while none is. */
  private held: string | null = null;

  constructor() {
    const view = this.document.defaultView;
    if (!view) return;
    view.addEventListener('keydown', this.onKeyDown);
    view.addEventListener('keyup', this.onKeyUp);
    view.addEventListener('blur', this.release);
    this.document.addEventListener('visibilitychange', this.onVisibility);
    inject(DestroyRef).onDestroy(() => {
      view.removeEventListener('keydown', this.onKeyDown);
      view.removeEventListener('keyup', this.onKeyUp);
      view.removeEventListener('blur', this.release);
      this.document.removeEventListener('visibilitychange', this.onVisibility);
    });
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (this.call.phase() !== 'in' || this.settings().talkMode !== 'push') return;
    if (event.code !== this.settings().pushKey || event.defaultPrevented) return;
    if (event.ctrlKey || event.altKey || event.metaKey || event.isComposing || takesTypedText(event.target)) return;
    event.preventDefault();
    if (this.held !== null) return;
    this.held = event.code;
    this.call.setPushing(true);
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    if (event.code === this.held) this.release();
  };

  private readonly onVisibility = (): void => {
    if (this.document.visibilityState === 'hidden') this.release();
  };

  private readonly release = (): void => {
    if (this.held === null) return;
    this.held = null;
    this.call.setPushing(false);
  };
}
