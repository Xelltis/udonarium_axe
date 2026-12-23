import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChildren,
} from '@angular/core';
import { ChatTabNameService } from '@axe/application/chat/chat-tab-name.service';
import { VisibleChatTabsService } from '@axe/application/chat/visible-chat-tabs.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { heardTextOf, wordsFitting } from '@axe/domain/tabletop/board-switch/heard-words';
import type { SwitchAction } from '@axe/domain/tabletop/board-switch/switch-definition';
import {
  isSwitchWordHeard,
  MAX_SWITCH_WORD_LENGTH,
  MAX_SWITCH_WORDS,
  newSwitchWord,
  repeatsEarlierWord,
  SWITCH_HEARD_FROM,
  SWITCH_WORD_MATCHES,
  SwitchHeard,
  SwitchWord,
  withPastedWords,
} from '@axe/domain/tabletop/board-switch/switch-heard';
import { readSwitchWord } from '@axe/domain/tabletop/board-switch/switch-read';
import { SwitchActionListComponent } from '@axe/features/tabletop/board-switch/switch-action-list.component';
import {
  SwitchChoice,
  SwitchChoiceSelectComponent,
} from '@axe/features/tabletop/board-switch/switch-choice-select.component';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * What a switch listens for: whose lines, in which tab, and the words, each with how it is held against
 * a line and what is done for it alone.
 *
 * A text tried in the box at the foot marks the words it would be heard as, by the same comparing the
 * room's lines go through, and does nothing.
 */
@Component({
  selector: 'switch-heard-fields',
  templateUrl: './switch-heard-fields.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SwitchActionListComponent, SwitchChoiceSelectComponent, TranslocoModule],
  host: { class: 'flex min-w-0 flex-col gap-1.5' },
})
export class SwitchHeardFieldsComponent {
  private readonly visibleTabs = inject(VisibleChatTabsService).tabs;
  private readonly tabNames = inject(ChatTabNameService);
  private readonly injector = inject(Injector);
  private readonly t = inject(TRANSLATE_FN);

  readonly heard = input.required<SwitchHeard>();
  /** How many more actions the whole switch may hold, those of every word counted in. */
  readonly spare = input.required<number>();
  readonly heardChange = output<SwitchHeard>();

  protected readonly froms = SWITCH_HEARD_FROM;
  protected readonly matches = SWITCH_WORD_MATCHES;
  protected readonly maxWords = MAX_SWITCH_WORDS;
  protected readonly maxLength = MAX_SWITCH_WORD_LENGTH;

  /** The places of the words whose own actions are shown. */
  private readonly opened = signal<ReadonlySet<number>>(new Set());
  /** The text being tried against the words. */
  protected readonly tried = signal('');
  private readonly rows = viewChildren<ElementRef<HTMLInputElement>>('wordText');

  protected readonly full = computed(() => this.heard().words.length >= MAX_SWITCH_WORDS);

  /**
   * The tabs a switch may listen to: those the players may read but the system's noticeboard, and the
   * one it is set to however it is kept, marked as one it hears nothing in.
   */
  protected readonly tabs = computed<SwitchChoice[]>(() => {
    const chosen = this.heard().tab;
    return this.visibleTabs()
      .filter((tab) => !tab.isSystemTab && (tab.plCanView || tab.identifier === chosen))
      .map((tab) => {
        const name = this.tabNames.nameOf(tab);
        return {
          value: tab.identifier,
          name: tab.plCanView ? name : this.t('feature.boardSwitch.heard.deafTab', { name }),
        };
      });
  });

  /** The places of the words the text being tried is heard as. */
  protected readonly fitting = computed<ReadonlySet<number>>(
    () => new Set(wordsFitting(this.heard().words, heardTextOf(this.tried())))
  );

  /** What came of the text being tried, in words; empty while there is none. */
  protected readonly verdict = computed(() => {
    if (this.tried().length < 1) return '';
    const places = [...this.fitting()].map((at) => at + 1);
    if (places.length < 1) return this.t('feature.boardSwitch.heard.fitsNone');
    return this.t('feature.boardSwitch.heard.fits', {
      places: places.join(this.t('feature.boardSwitch.heard.placeSeparator')),
    });
  });

  protected isOpen(at: number): boolean {
    return this.opened().has(at);
  }

  /** Whether a word says the same as one above it, which answers for it. */
  protected repeats(at: number): boolean {
    return repeatsEarlierWord(this.heard().words, at);
  }

  protected isBlank(word: SwitchWord): boolean {
    return !isSwitchWordHeard(word);
  }

  protected toggle(at: number): void {
    const next = new Set(this.opened());
    if (!next.delete(at)) next.add(at);
    this.opened.set(next);
  }

  protected setFrom(from: string): void {
    this.heardChange.emit({ ...this.heard(), from: readSwitchWord(from, SWITCH_HEARD_FROM) });
  }

  protected setTab(tab: string): void {
    this.heardChange.emit({ ...this.heard(), tab });
  }

  protected setText(at: number, text: string): void {
    this.replace(at, { text });
  }

  protected setMatch(at: number, match: string): void {
    this.replace(at, { match: readSwitchWord(match, SWITCH_WORD_MATCHES) });
  }

  protected setActions(at: number, actions: SwitchAction[]): void {
    this.replace(at, { actions });
  }

  /** Adds a blank word at the end, ready to be written on. */
  protected add(): void {
    if (this.full()) return;
    this.writeWords([...this.heard().words, newSwitchWord()]);
    afterNextRender(() => this.rows().at(-1)?.nativeElement.focus(), { injector: this.injector });
  }

  /** Puts a text of several lines in as a word a line; one of a single line is pasted as any text is. */
  protected paste(at: number, event: ClipboardEvent): void {
    const pasted = event.clipboardData?.getData('text/plain') ?? '';
    if (!/[\r\n]/.test(pasted.trimEnd())) return;
    event.preventDefault();
    const words = this.heard().words;
    const next = withPastedWords(words, pasted, at);
    this.reorder((place) => (place > at ? place + next.length - words.length : place));
    this.writeWords(next);
  }

  protected move(at: number, by: -1 | 1): void {
    const words = [...this.heard().words];
    const to = at + by;
    if (!words[at] || !words[to]) return;
    [words[at], words[to]] = [words[to], words[at]];
    this.reorder((place) => (place === at ? to : place === to ? at : place));
    this.writeWords(words);
  }

  protected remove(at: number): void {
    this.reorder((place) => (place === at ? null : place > at ? place - 1 : place));
    this.writeWords(this.heard().words.filter((_, place) => place !== at));
  }

  private replace(at: number, change: Partial<SwitchWord>): void {
    this.writeWords(this.heard().words.map((word, place) => (place === at ? { ...word, ...change } : word)));
  }

  private writeWords(words: SwitchWord[]): void {
    this.heardChange.emit({ ...this.heard(), words });
  }

  /** Has the words left open follow them to where they now stand; null for one that is gone. */
  private reorder(to: (place: number) => number | null): void {
    this.opened.set(new Set([...this.opened()].map(to).filter((place) => place !== null)));
  }
}
