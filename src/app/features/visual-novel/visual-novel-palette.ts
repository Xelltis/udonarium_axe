import { computed, inject, signal, type WritableSignal } from '@angular/core';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import type { PaletteLinePicked } from '@axe/application/chat/chat-palette-registry.service';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { crowdKindOf } from '@axe/domain/chat/palette-crowd';
import { commandEndOf } from '@axe/domain/chat/palette-line-face';
import { ChatInputLentLine } from '@axe/features/chat/chat-input/chat-input-lent-line';
import { PaletteDesk } from '@axe/features/chat/chat-palette/palette-desk';
import { PaletteLinePicker, paletteLineText } from '@axe/features/chat/chat-palette/palette-line-picker';

/** What the palettes ask of the novel mode they stand in. */
export interface VisualNovelPaletteHost {
  /** What is written in the input, one row high, so that a break in it is written `\n`. */
  readonly text: WritableSignal<string>;
  /** The input, while it is drawn. */
  input(): HTMLInputElement | undefined;
  /** The identifier of whoever speaks. */
  speaker(): string;
  /** Sends what the input holds. */
  send(): void;
}

/**
 * The palettes novel mode has out, pressed as those of the chat window are: a line goes into the input for
 * its own piece to say, or each of a crowd, over what was being written, and leaves who speaks as they were.
 *
 * Made where services can be injected, as a field of the screen.
 */
export class VisualNovelPalette {
  private readonly objectStore = inject(ObjectStore);
  private readonly speakers = inject(ChatSpeakerService);
  private readonly names = inject(PieceNameService);
  private readonly t = inject(TRANSLATE_FN);

  constructor(private readonly host: VisualNovelPaletteHost) {}

  /** The pieces whose palettes are out. */
  readonly desk = new PaletteDesk();

  /** Whether the palettes are in view. */
  readonly shown = signal(false);

  /** The line last pressed, picked out in the palette it stands in. */
  readonly pressed = signal<PaletteLinePicked | null>(null);

  private readonly lent = new ChatInputLentLine();

  /** The pieces the line in the input is said as; none while it is the writer's own. */
  readonly sayers = computed(() =>
    this.lent
      .owners()
      .filter((owner) => this.objectStore.get(owner) instanceof GameCharacter && this.speakers.maySpeakAs(owner))
  );

  /** Who says the line in the input, as shown; null while it is the writer's own. */
  readonly sayerName = computed(() => {
    const [first, ...others] = this.sayers();
    const piece = this.objectStore.get(first);
    if (!(piece instanceof GameCharacter)) return null;
    const name = this.names.shown(piece);
    return others.length > 0 ? this.t('feature.chat.palette.sayAsAllOf', { name: crowdKindOf(name) }) : name;
  });

  private readonly lines = new PaletteLinePicker({
    text: () => paletteLineText(this.host.text()),
    put: (text, sayers) => this.put(text, sayers),
    send: () => this.host.send(),
  });

  /** Puts a line pressed in the input, with the caret after its command, and sends it on a second press. */
  press(line: PaletteLinePicked): void {
    this.pressed.set(line);
    this.lines.press(line.row.text, line.sayers);
    if (!line.byTouch) this.caretAfterCommand();
  }

  /** Says a line at one press, from the mark at its end. */
  say(line: PaletteLinePicked): void {
    this.pressed.set(line);
    this.lines.cancel();
    this.put(line.row.text, line.sayers);
    this.host.send();
  }

  /** Puts a line taken from a search with Enter in the input, with the caret after its command. */
  take(line: PaletteLinePicked): void {
    this.pressed.set(line);
    this.put(line.row.text, line.sayers);
    this.caretAfterCommand();
  }

  /** Puts a piece's line in the input away, sent or not, and brings back what was being written. True where it held one. */
  putLineAway(): boolean {
    const draft = this.lent.release();
    if (draft === null) return false;
    this.host.text.set(draft);
    return true;
  }

  /** Brings the palettes into view, of whoever speaks where none are out yet, or takes them out of it. */
  toggle(): void {
    if (!this.shown() && this.desk.pieces().length === 0) this.desk.open(this.host.speaker());
    this.shown.update((shown) => !shown);
  }

  private put(text: string, sayers: readonly string[]): void {
    this.lent.lay(sayers, this.host.text());
    this.host.text.set(text.replace(/\n/g, '\\n'));
  }

  private caretAfterCommand(): void {
    const input = this.host.input();
    if (!input) return;
    const text = this.host.text();
    // Written here as well, as the caret can stand only in what the input holds already.
    input.value = text;
    const at = commandEndOf(text);
    input.focus();
    input.setSelectionRange(at, at);
  }
}
