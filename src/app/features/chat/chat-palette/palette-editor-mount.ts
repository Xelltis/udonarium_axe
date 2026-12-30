import { computed, inject, signal, untracked } from '@angular/core';
import { ChatPreferencesService } from '@axe/application/chat/chat-preferences.service';
import type { ChatEditorField, ChatEditorHost } from '@axe/features/chat/chat-editor/chat-editor';
import { CHAT_EDITOR_LOADER, type ChatEditorModule } from '@axe/features/chat/chat-editor/chat-editor-loader';
import type { TextStretch } from '@axe/features/chat/chat-palette/palette-text-find';
import { markFoundRanges } from '@axe/features/chat/chat-search/chat-search-marks';
import { whenNotComposing } from '@axe/ui/directives/composing-mark.directive';
import { followPlainBox, type PlainBoxStand } from '@axe/ui/plain-box-handover';

/** The most of the words found that are marked at once: more would hold up the typing of what is looked for. */
const MARKED_MOST = 500;

/** What the editor of a chat palette's text is put into, and the text area it takes the place of. */
export interface PaletteEditorMountHost {
  /** Whether the palette's text is being written. */
  isEditing(): boolean;
  /** The element the editor is drawn in, while the template has one. */
  place(): HTMLElement | null;
  /** The text area the palette is written in until the editor arrives, while the template has one. */
  textArea(): HTMLTextAreaElement | null;
  /** The palette's text as it is being written. */
  text(): string;
  /** What the editor asks of the palette it is mounted in. */
  readonly api: ChatEditorHost;
}

/**
 * Fetches the editor that colours each line of a palette's text and marks what will not work, puts
 * it in the edit area in place of the text area, and keeps the edit area at the line the list was at.
 *
 * Made where services can be injected, as a field of the palette it belongs to. The palette runs
 * {@link fetchWhileEditing} and {@link follow} in effects of its own, so that they stand in order
 * among the palette's other effects.
 */
export class PaletteEditorMount {
  private readonly chatPreferences = inject(ChatPreferencesService);
  private readonly editorLoader = inject(CHAT_EDITOR_LOADER);

  private readonly module = signal<ChatEditorModule | null>(null);
  private editor: ChatEditorField | null = null;
  /** The line of the text writing starts at, for the edit area to be scrolled to once drawn; null once it stands. */
  private startLine: number | null = null;
  /** How far down the text area was scrolled as the editor came to take its place, as a share of it. */
  private scrollShare: number | null = null;
  /** Whether any words found are marked in the editor. */
  private hasMarked = false;
  /** Where the text area was scrolled to for the line to start at, to tell whether the reader has gone on from there. */
  private areaScrolledTo = 0;
  /** Where the reader stands in the text area the editor arrived to take the place of, read as it is put in. */
  private plainStand: (() => PlainBoxStand) | null = null;

  constructor(private readonly host: PaletteEditorMountHost) {}

  /**
   * Whether the palette is written in the editor, for a reader who has it on and once it has
   * arrived.
   */
  readonly active = computed(() => this.host.isEditing() && this.chatPreferences.richInput() && this.module() !== null);

  /** The editor, while it is mounted. */
  get field(): ChatEditorField | null {
    return this.editor;
  }

  /** Fetches the editor while the palette is being written by a reader who has it on, where it has not arrived. */
  fetchWhileEditing(): void {
    if (!this.host.isEditing() || !this.chatPreferences.richInput() || this.module()) return;
    untracked(
      () =>
        void this.editorLoader().then((module) =>
          whenNotComposing(this.host.textArea(), () => {
            if (!module) return;
            this.handOverFromTextArea();
            this.module.set(module);
          })
        )
    );
  }

  /** Puts the editor into the edit area while the palette is being written, and takes it down after. */
  follow(): void {
    const place = this.host.place();
    const module = this.module();
    untracked(() => {
      if (this.editor && this.editor.parent !== place) {
        this.editor.destroy();
        this.editor = null;
      }
      if (!place || !module || this.editor) return;
      const text = this.host.text();
      const left = this.plainStand?.() ?? null;
      const start = left ?? { selection: { from: 0, to: 0 }, focused: false };
      this.plainStand = null;
      this.editor = module.mountChatEditor(place, { text, ...start }, this.host.api);
      this.editor.refresh(false);
      const isUntouched = !left || (this.scrollShare === null && left.selection.from === this.offsetOf(this.startLine));
      if (this.startLine !== null && isUntouched) this.goTo(this.startLine);
      else if (this.scrollShare !== null) place.scrollTop = this.scrollShare * place.scrollHeight;
      this.scrollShare = null;
    });
  }

  /**
   * Follows the text area as the editor arrives to take its place, for where the reader stands in it
   * to be read as the editor is put in: the caret, and whether it has the keys. How far down it is
   * scrolled is kept as the editor arrives, as a text area taken off the page is scrolled no more.
   * Let go as editing ends.
   */
  private handOverFromTextArea(): void {
    const area = this.host.textArea();
    if (!area || !this.host.isEditing() || !this.chatPreferences.richInput()) return;
    this.plainStand = followPlainBox(area);
    const hasGoneOn = Math.abs(area.scrollTop - this.areaScrolledTo) > 2;
    this.scrollShare = hasGoneOn ? area.scrollTop / Math.max(1, area.scrollHeight) : null;
  }

  /** Has writing start at a line of the text, which is shown at the top of the edit area once that is drawn. */
  startAt(line: number): void {
    this.startLine = line;
  }

  /** Lets go of where the reader stood in the text area, as editing ends. */
  closed(): void {
    this.plainStand = null;
    this.startLine = null;
    this.areaScrolledTo = 0;
    this.mark([], null);
  }

  /** Shows the line writing starts at, in the editor or the text area, once it is drawn. */
  showStart(): void {
    if (this.startLine !== null) this.goTo(this.startLine);
  }

  /** Puts another text in the edit area, to go on at a line of it; the text area has its own from the palette. */
  put(text: string, line: number): void {
    this.startLine = line;
    this.editor?.setText(text, undefined, false);
  }

  /** The line of the text the caret is on. */
  lineAtCaret(): number {
    const caret = this.editor?.selection().from ?? this.host.textArea()?.selectionStart ?? 0;
    return this.host.text().slice(0, caret).split('\n').length - 1;
  }

  /** Selects a stretch of the text and brings it into sight, the keys staying where they are. */
  reveal(stretch: TextStretch): void {
    if (this.editor) {
      this.editor.reveal(stretch);
      return;
    }
    const area = this.host.textArea();
    if (!area) return;
    area.setSelectionRange(stretch.from, stretch.to);
    this.scrollArea(area, this.host.text().slice(0, stretch.from).split('\n').length - 3);
  }

  /** Marks stretches of the text as found, one of them as the one the reader is at, where the browser can. */
  mark(found: readonly TextStretch[], current: TextStretch | null): void {
    const { editor } = this;
    if (!editor || (found.length === 0 && !this.hasMarked)) return;
    this.hasMarked = found.length > 0;
    const drawn = found.slice(0, MARKED_MOST).flatMap((one) => editor.rangeOf(one) ?? []);
    markFoundRanges(editor.parent, drawn, current && editor.rangeOf(current));
  }

  /** Puts the keys in the edit area, the text staying where it is scrolled to. */
  focus(): void {
    if (this.editor) this.editor.focus();
    else this.host.textArea()?.focus({ preventScroll: true });
  }

  /** Where a line of the text starts in it. */
  private offsetOf(line: number | null): number {
    const lines = this.host
      .text()
      .split('\n')
      .slice(0, line ?? 0);
    return lines.reduce((sum, one) => sum + one.length + 1, 0);
  }

  /**
   * Puts the caret at the start of a line and the line at the top. A text area just drawn is given the text here, as
   * its form gives it a moment later, until when there is no line in it to go to.
   */
  private goTo(line: number): void {
    const from = this.offsetOf(line);
    if (this.editor) {
      this.editor.reveal({ from, to: from }, 'start');
      return;
    }
    const area = this.host.textArea();
    if (!area) return;
    const text = this.host.text();
    if (area.value !== text) area.value = text;
    area.setSelectionRange(from, from);
    this.scrollArea(area, line);
    this.areaScrolledTo = area.scrollTop;
  }

  /** Scrolls the text area to about a line, which it has no telling the height of. */
  private scrollArea(area: HTMLTextAreaElement, line: number): void {
    const count = this.host.text().split('\n').length;
    area.scrollTop = (Math.max(0, line) / Math.max(1, count)) * area.scrollHeight;
  }

  /** Takes the editor down, as the palette goes. */
  destroy(): void {
    this.mark([], null);
    this.editor?.destroy();
  }
}
