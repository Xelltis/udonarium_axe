import { inject, Injectable } from '@angular/core';
import { ChatPaletteRegistryService } from '@axe/application/chat/chat-palette-registry.service';
import { ChatPreferencesService } from '@axe/application/chat/chat-preferences.service';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { type ObjectPanelPlace, ObjectPanelService } from '@axe/features/panels/object-panel.service';

/**
 * Gets the chat palette of a piece out from a menu, a bar or a key: where the reader is rather than in one
 * more window, so that it stands with the box its lines go into.
 */
@Injectable({ providedIn: 'root' })
export class ChatPaletteShowService {
  private readonly registry = inject(ChatPaletteRegistryService);
  private readonly preferences = inject(ChatPreferencesService);
  private readonly objectPanels = inject(ObjectPanelService);

  /**
   * Shows the chat palette of a character in the window showing palettes the reader used last, a chat
   * window among them, brought in front, or in a window of palettes of its own, as
   * `ObjectPanelService.openChatPalette` opens it, where none stands or the reader keeps palettes apart
   * from the chat (`ChatPreferencesService.palettesApart`). It leaves who the chat speaks as alone: a line
   * of the palette is said as its own piece.
   */
  show(character: GameCharacter, place: ObjectPanelPlace = {}): void {
    const active = this.registry.active();
    const standing = active?.kind === 'chat' && this.preferences.palettesApart() ? this.registry.apart() : active;
    if (!standing) {
      this.objectPanels.openChatPalette(character, place);
      return;
    }
    if (standing.openPalette(character.identifier)) standing.bringForward();
  }

  /**
   * Turns the palettes in view to that of a character chosen to act with, in the window used last. None
   * comes into view for it: whoever has them put away chose a character, not a palette.
   */
  goAlong(character: GameCharacter): void {
    const standing = this.registry.goingAlong();
    if (standing?.goAlong) standing.goAlong(character.identifier);
    else standing?.openPalette(character.identifier);
  }

  /** Shows the chat palette of a character as {@link show} does, or takes it out of view where it is in view. */
  toggle(character: GameCharacter): void {
    const standing = this.registry.showing(character.identifier);
    if (standing) standing.putPaletteAway();
    else this.show(character);
  }
}
