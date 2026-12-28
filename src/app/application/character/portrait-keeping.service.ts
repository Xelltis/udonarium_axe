import { inject, Injectable } from '@angular/core';
import { ChatPaletteWriteService } from '@axe/application/chat/chat-palette-write.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { arrangePictures, placesAfter, renumberPortraitCalls } from '@axe/domain/character/portrait-order';
import { ChatPalette } from '@axe/domain/chat/chat-palette';
import type { DataElement } from '@axe/domain/data/data-element';
import { Hotbar } from '@axe/domain/hotbar/hotbar';
import { encodeHotbarPayload } from '@axe/domain/hotbar/hotbar-payload';

/**
 * Putting a character's portraits in another order, with everything that names one of them by its number
 * going on naming the same picture: which one the piece shows, the lines of its palettes that end in
 * `@3` or set `:ICON=3`, and the slots of this seat's own hotbar that change its look. What each seat
 * speaks with is kept by the picture (see `GameCharacter.selectedPortraitIndex`) and needs no telling.
 *
 * Every screen that moves a portrait moves it through here.
 */
@Injectable({ providedIn: 'root' })
export class PortraitKeepingService {
  private readonly palettes = inject(ChatPaletteWriteService);
  private readonly snackbar = inject(SnackbarService);
  private readonly t = inject(TRANSLATE_FN);

  /**
   * Puts the pictures in an order, and offers to put them back; nothing where they stand in it already.
   * A picture the order leaves out stays, after the others.
   */
  arrange(character: GameCharacter, order: readonly DataElement[]): void {
    const before = picturesOf(character);
    if (order.every((picture, index) => picture === before[index])) return;
    const lines = this.put(character, order);
    const said = lines > 0 ? 'feature.inventory.sheet.portraitsMovedLines' : 'feature.inventory.sheet.portraitsMoved';
    this.snackbar.show(this.t(said, { lines }), {
      action: { label: this.t('common.button.undo'), run: () => void this.put(character, before) },
    });
  }

  /** Puts the pictures in an order, with what names them by number after them; answers how many lines were changed. */
  private put(character: GameCharacter, order: readonly DataElement[]): number {
    const images = character.imageDataElement;
    if (!images) return 0;
    const before = picturesOf(character);
    const shown = Math.min(character.shownPicture, before.length - 1);
    arrangePictures(images, order);
    const movedTo = placesAfter(before, picturesOf(character));
    const now = movedTo(shown);
    if (now === null || now === shown || !character.showPicture(now)) character.update();
    this.renumberOwnSlots(character, movedTo);
    return this.renumberPalettes(character, movedTo);
  }

  private renumberPalettes(character: GameCharacter, movedTo: (place: number) => number | null): number {
    let lines = 0;
    for (const palette of character.children) {
      if (!(palette instanceof ChatPalette)) continue;
      const { text, changed } = renumberPortraitCalls(`${palette.value ?? ''}`, movedTo);
      if (changed > 0 && this.palettes.writeLines(palette, text)) lines += changed;
    }
    return lines;
  }

  private renumberOwnSlots(character: GameCharacter, movedTo: (place: number) => number | null): void {
    for (const slot of Hotbar.mine()?.slots ?? []) {
      const { options } = slot;
      if (options.kind !== 'appearance' || slot.characterIdentifier !== character.identifier) continue;
      const image = movedTo(options.image) ?? options.image;
      const portrait = movedTo(options.portrait) ?? options.portrait;
      if (image === options.image && portrait === options.portrait) continue;
      slot.payload = encodeHotbarPayload({ ...options, image, portrait });
    }
  }
}

function picturesOf(character: GameCharacter): DataElement[] {
  return [...(character.imageDataElement?.children ?? [])] as DataElement[];
}
