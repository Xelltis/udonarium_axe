import { computed, inject } from '@angular/core';
import { PaletteFoldService } from '@axe/application/chat/palette-fold.service';
import { PaletteLookService } from '@axe/application/chat/palette-look.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { evaluateCharacterReferences } from '@axe/domain/chat/chat-palette';
import { headingsOverLine, paletteHeadingKeys, rowsUnfolded } from '@axe/domain/chat/palette-fold';
import { type PaletteLineFace, paletteLineFace } from '@axe/domain/chat/palette-line-face';
import { PaletteRow, paletteRowsOf, type PaletteTab, paletteTabsOf } from '@axe/domain/chat/palette-rows';
import { ChatPaletteTabService } from '@axe/features/chat/chat-palette/chat-palette-tab.service';

/**
 * What a list of a piece's chat palette shows: the palette's lines read for drawing, the tab of them
 * open and the headings folded shut, the same wherever the palette is listed, since the tab open and
 * the folds are kept for the reader rather than for the list.
 *
 * Made where services can be injected, as a field of whatever lists the palette, and handed to the
 * list that draws it (`ChatPaletteListComponent`).
 */
export class PaletteListView {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly folds = inject(PaletteFoldService);
  private readonly tabMemory = inject(ChatPaletteTabService);
  private readonly look = inject(PaletteLookService);

  /**
   * @param character The piece whose palette is listed, or null to list nothing.
   * @param keeper The piece the tab open and the folds are kept for: one of a crowd for all of it, so that
   * the list stays as it was while it is said as another of them.
   */
  constructor(
    readonly character: () => GameCharacter | null,
    private readonly keeper: () => GameCharacter | null = character
  ) {}

  /** Every line of the palette, read for drawing; none without a piece or a palette. */
  readonly rows = computed((): PaletteRow[] => {
    const palette = this.character()?.chatPalette ?? null;
    if (!palette) return [];
    this.objectChange.versionOf(palette.identifier)();
    return paletteRowsOf(palette.getPalette());
  });

  /** Whether the palette holds anything but blank lines. */
  readonly holdsLines = computed(() => this.rows().some((row) => row.kind !== 'empty'));

  /** The tabs the palette is parted into by its `◆◆name` lines; none for a palette with no such line. */
  readonly tabs = computed(() => paletteTabsOf(this.rows()));

  /** The tabs as they stand, a row at a time, each with its place among them all. */
  readonly tabRows = computed(() => {
    const rows: { readonly tab: PaletteTab; readonly at: number }[][] = [];
    this.tabs().forEach((tab, at) => {
      if (at === 0 || tab.startsRow) rows.push([]);
      rows.at(-1)!.push({ tab, at });
    });
    return rows;
  });

  /** The tab open, kept for each piece while the page is; -1 for a palette with no tabs. */
  readonly activeTab = computed(() => {
    const tabs = this.tabs();
    if (tabs.length < 1) return -1;
    return Math.min(this.tabMemory.tabOf(this.keeper()?.identifier ?? ''), tabs.length - 1);
  });

  /** The rows of the tab open, or the whole palette where it has no tabs. */
  readonly shownRows = computed((): PaletteRow[] => {
    const at = this.activeTab();
    return at < 0 ? this.rows().filter((row) => row.kind !== 'tabRow') : this.tabs()[at].rows;
  });

  /** The headings of the tab open, sub-headings among them, in the order they are written. */
  readonly headings = computed((): PaletteRow[] => this.shownRows().filter((row) => row.kind === 'heading'));

  /** The key each heading of the palette is folded by, by its line, over every tab. */
  private readonly headingKeys = computed(() => paletteHeadingKeys(this.rows()));

  /** The keys of the headings this reader keeps folded in this piece's palette. */
  private readonly foldedHeadings = computed(() => this.folds.foldedOf(this.keeper()?.name ?? ''));

  /** The rows drawn: those of the tab open, with the rows under a folded heading left out. */
  readonly drawnRows = computed((): PaletteRow[] =>
    rowsUnfolded(this.shownRows(), this.headingKeys(), this.foldedHeadings())
  );

  /**
   * The name and the command of each line drawn that has both, by its line, its references filled in
   * from the piece (see `paletteLineFace`). A line with no name apart from its command stands whole as its
   * name, where filling it in changes it. Worked out only while a list reads it, and again as the piece's
   * data or palette changes. None for a reader who has lines listed as they are written.
   */
  readonly faces = computed((): ReadonlyMap<number, PaletteLineFace> => {
    const faces = new Map<number, PaletteLineFace>();
    if (this.look.dense()) return faces;
    for (const row of this.drawnRows()) {
      const face = row.kind === 'command' ? this.partedFace(row) : null;
      if (face) faces.set(row.lineIndex, face);
    }
    return faces;
  });

  private partedFace(row: PaletteRow): PaletteLineFace | null {
    const piece = this.character();
    if (!piece) return null;
    if (piece.rootDataElement) this.objectChange.versionOf(piece.rootDataElement.identifier)();
    const text = /[{｛]/.test(row.text)
      ? evaluateCharacterReferences(row.text, piece, undefined, 'always').text
      : row.text;
    return paletteLineFace(text) ?? (text === row.text ? null : { name: text, formula: '' });
  }

  /**
   * The name and command a line is shown by, drawn in the list or found by a search under a fold or another
   * tab: the line whole as its name, where it has none apart from its command, or is listed as written.
   */
  faceOf(row: PaletteRow): PaletteLineFace {
    if (this.look.dense()) return { name: row.text, formula: '' };
    return this.faces().get(row.lineIndex) ?? this.partedFace(row) ?? { name: row.text.trim(), formula: '' };
  }

  /** Whether a heading of the palette is folded shut. */
  isFolded(row: PaletteRow): boolean {
    return this.foldedHeadings().has(this.headingKeys().get(row.lineIndex) ?? '');
  }

  /** Folds a heading shut, or opens it, for this piece's palette in this browser. */
  toggleFold(row: PaletteRow): void {
    const key = this.headingKeys().get(row.lineIndex);
    if (key === undefined) return;
    this.folds.setFolded(this.keeper()?.name ?? '', key, !this.isFolded(row));
  }

  /** Folds every heading of the palette shut, or opens them all. */
  foldAll(folded: boolean): void {
    this.folds.setAllFolded(this.keeper()?.name ?? '', [...this.headingKeys().values()], folded);
  }

  /** Opens a tab of the palette, and keeps it open for this piece while the page is. */
  chooseTab(index: number): void {
    this.tabMemory.choose(this.keeper()?.identifier ?? '', index);
  }

  /**
   * Brings a line into the rows drawn: the heading and sub-heading folded over it are opened, and the
   * tab it stands in. True where another tab had to be opened, whose rows are drawn only later.
   */
  openTo(lineIndex: number): boolean {
    for (const over of headingsOverLine(this.rows(), lineIndex)) {
      if (this.isFolded(over)) this.toggleFold(over);
    }
    const tab = this.tabs().findIndex((candidate) => candidate.rows.some((row) => row.lineIndex === lineIndex));
    if (tab < 0 || tab === this.activeTab()) return false;
    this.chooseTab(tab);
    return true;
  }
}
