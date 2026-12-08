import { inject, Injectable } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ChatPalette } from '@axe/domain/chat/chat-palette';

/**
 * Rewriting a piece's palettes, the chat palette and the remote controller's alike: the one check
 * every panel that edits a palette writes through. A palette is a piece's, so it is rewritten by a seat
 * that may handle the piece, though any seat may still read and send from one.
 */
@Injectable({ providedIn: 'root' })
export class ChatPaletteWriteService {
  private readonly permission = inject(RolePermissionService);

  /**
   * Whether this seat may rewrite a palette: one of a piece it may handle
   * (`RolePermissionService.canHandle`), which a guest may of none and a player the room keeps to their
   * own pieces of only their own and those everyone may use. A palette no piece keeps, or none, any
   * role but a guest may.
   */
  mayWrite(palette: ChatPalette | null): boolean {
    return this.permission.canHandle(palette);
  }

  /** Writes a palette's lines; nothing for a seat that may not. Whether they were written. */
  writeLines(palette: ChatPalette, text: string): boolean {
    if (!this.mayWrite(palette)) return false;
    palette.setPalette(text);
    return true;
  }

  /**
   * Sets the dice system a palette rolls under, by id; nothing for a seat that may not, nor where the
   * palette rolls under it already. Whether it was set.
   */
  setDiceBot(palette: ChatPalette, id: string): boolean {
    if (!this.mayWrite(palette) || palette.dicebot === id) return false;
    palette.dicebot = id;
    return true;
  }
}
