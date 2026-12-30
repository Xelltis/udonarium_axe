import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { CharacterMacroService } from '@axe/application/chat/character-macro.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { Logger } from '@axe/core/logging/logger';
import { ObjectStore } from '@axe/core/sync/object-store';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import type { PaletteRow } from '@axe/domain/chat/palette-rows';
import { ChatPaletteListComponent } from '@axe/features/chat/chat-palette/chat-palette-list.component';
import { ChatPaletteTabsComponent } from '@axe/features/chat/chat-palette/chat-palette-tabs.component';
import { PaletteListView } from '@axe/features/chat/chat-palette/palette-list-view';
import { HandheldPiecesService } from '@axe/features/handheld/handheld-pieces.service';
import { TranslocoModule } from '@jsverse/transloco';

/** How many of the latest lines are shown over the palette, for what a press came to. */
const LINES_SHOWN = 3;

/** The palette of the reader's piece on a phone, a press saying a line, with what was said last over it. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'handheld-palette',
  templateUrl: './handheld-palette.component.html',
  imports: [ChatPaletteListComponent, ChatPaletteTabsComponent, TranslocoModule],
})
export class HandheldPaletteComponent {
  private readonly macro = inject(CharacterMacroService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly objectStore = inject(ObjectStore);
  protected readonly pieces = inject(HandheldPiecesService);
  protected readonly view = new PaletteListView(() => this.pieces.current());

  protected readonly lines = computed(() => {
    this.objectChange.collectionOf('chat')();
    const tab = this.macro.currentTab();
    if (!tab || !this.objectStore.get<ChatTabList>('ChatTabList')) return [];
    this.objectChange.versionOf(tab.identifier)();
    return tab.chatMessages
      .filter((message) => message.isDisplayable)
      .slice(-LINES_SHOWN)
      .map((message) => ({ id: message.identifier, name: message.name, words: message.text }));
  });

  protected say({ text }: PaletteRow): void {
    const piece = this.pieces.current();
    if (!piece || !text.trim()) return;
    this.macro
      .sendAsCharacter(piece, text.replace(/\\n/g, '\n'), { tab: this.macro.currentTab() })
      .catch((reason: unknown) => Logger.warn('[Handheld] could not say a line', reason));
  }
}
