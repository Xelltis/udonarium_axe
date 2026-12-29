import { computed, signal } from '@angular/core';
import {
  paletteTabAtLine,
  type PaletteTabDraft,
  paletteTabSpan,
  withPaletteSpan,
  withPaletteTab,
} from '@axe/domain/chat/palette-edit';
import { paletteRowsOf, paletteTabsOf } from '@axe/domain/chat/palette-rows';

/** How much of a palette is being rewritten: the tab open, or all of it. */
export type PaletteEditScope = 'tab' | 'all';

/** What came of a palette rewritten: its text, and the line of it the reader left off at. */
export interface PaletteRewritten {
  readonly text: string;
  readonly line: number;
}

/**
 * A palette being rewritten, all of it or a tab of it alone, going from the one to the other with what was written
 * kept. Lines are told by their number, in the palette or in the text being written.
 */
export class PaletteDraft {
  private readonly chosen = signal<PaletteEditScope>('all');
  private readonly tab = signal<PaletteTabDraft | null>(null);

  /** What the edit area holds. */
  readonly text = signal('');

  readonly scope = this.chosen.asReadonly();

  /** The name of the tab the draft is of, or was before it was of the whole; null for a palette with no tabs. */
  readonly tabName = computed(() => this.tab()?.name ?? null);

  private opened = '';
  /** The whole of the palette, but for what was written in the area since it was last turned to. */
  private lines: string[] = [];
  private areaWas = '';
  /** Whether more than the tab in the area was written, so that it is the whole that is written back. */
  private isWhole = false;

  /** Opens a palette to be rewritten, the tab given alone where there is one. Answers the line of the area to start at. */
  open(text: string, tabAt: number, line: number): number {
    this.opened = text;
    this.lines = text.split('\n');
    this.isWhole = false;
    return tabAt < 0 ? this.showAll(line) : this.showTab(tabAt, line);
  }

  /** Goes on with the whole of the palette or with the tab a line of the area stands in. Answers that line there. */
  turnTo(scope: PaletteEditScope, line: number): number {
    if (scope === this.chosen()) return line;
    const at = this.takeArea() + line;
    return scope === 'all' ? this.showAll(at) : this.showTab(Math.max(0, paletteTabAtLine(this.lines, at)), at);
  }

  /** Whether a palette read as the one opened here did, so that what is written here is for it as well. */
  isOf(palette: string): boolean {
    return palette === this.opened;
  }

  /**
   * What a palette reads once this is written to it: the one opened, or another that read the same. With the tab
   * alone written, the rest of each is left as it stands by now, whatever was written there meanwhile.
   */
  rewritten(now: string, line: number): PaletteRewritten {
    const tab = this.tab();
    if (this.chosen() === 'tab' && !this.isWhole && tab) {
      const written = withPaletteTab(now.split('\n'), tab, this.text());
      return { text: written.lines.join('\n'), line: written.from + line };
    }
    const { lines, from } = this.whole();
    const text = lines.join('\n');
    return { text: text === this.opened ? now : text, line: from + line };
  }

  /** Takes what the area holds into the whole. Answers the line of the whole the area starts at. */
  private takeArea(): number {
    if (this.text() !== this.areaWas) this.isWhole = true;
    const { lines, from } = this.whole();
    this.lines = lines;
    return from;
  }

  /** The whole of the palette with what the area holds in its place, and the line of it the area starts at. */
  private whole(): { readonly lines: string[]; readonly from: number } {
    const text = this.text();
    if (this.chosen() === 'all') return { lines: text.split('\n'), from: 0 };
    const span = paletteTabSpan(this.lines, this.tab()?.at ?? -1) ?? { from: 0, to: this.lines.length };
    return { lines: withPaletteSpan(this.lines, span, text), from: span.from };
  }

  private showAll(line: number): number {
    this.chosen.set('all');
    this.fill(this.lines.join('\n'));
    return line;
  }

  private showTab(at: number, line: number): number {
    const span = paletteTabSpan(this.lines, at);
    if (!span) return this.showAll(line);
    const text = this.lines.slice(span.from, span.to).join('\n');
    this.tab.set({ at, name: paletteTabsOf(paletteRowsOf(this.lines))[at].name, text });
    this.chosen.set('tab');
    this.fill(text);
    return Math.max(0, line - span.from);
  }

  private fill(text: string): void {
    this.text.set(text);
    this.areaWas = text;
  }
}
