import type { MenuEntryView } from '@axe/features/menu/menu-command.service';

/** The switches of what is drawn over the pieces, by the commands that switch them. */
const OVER_PIECES = ['nameLabels', 'resourceBars', 'buffs', 'speechBubbles'] as const;

/** The commands whose names say too much to stand under a mark, by the short names they go by there. */
const SHORT_NAMED: ReadonlySet<string> = new Set([
  'battleCutIn',
  'buffIconSize',
  'buffManager',
  'dungeonGenerator',
  'firstPerson',
  'firstPersonShare',
  'groundBrush',
  'importCharacter',
  'jukebox',
  'mapEditor',
  'nameLabels',
  'objectList',
  'ownedCharacters',
  'persona',
  'rangeShortcut',
  'releaseOwnership',
  'resourceBars',
  'scenarioText',
  'speechBubbles',
  'targetList',
  'visualNovel',
]);

/** A cell of a toolbar: a tool by itself, or the switches of what is drawn over the pieces, which stand together. */
export interface ToolbarCell {
  readonly id: string;
  readonly entry: MenuEntryView | null;
  readonly switches: readonly MenuEntryView[];
  /**
   * Whether the cell may be put away where the row is full: anything a list can press as well as the
   * row does, so not what draws itself, as the menu of a point of view or whose turn it is.
   */
  readonly mayPutAway: boolean;
}

/**
 * The cells a toolbar draws its entries in, in the order the entries stand in. Two or more switches of
 * what is drawn over the pieces standing side by side make one cell; one by itself is a tool like any.
 */
export function toolbarCellsOf(entries: readonly MenuEntryView[]): ToolbarCell[] {
  const cells: ToolbarCell[] = [];
  let run: MenuEntryView[] = [];
  const alone = (entry: MenuEntryView): ToolbarCell => ({
    id: entry.id,
    entry,
    switches: [],
    mayPutAway: entry.custom === null,
  });
  const endRun = () => {
    if (run.length > 1) cells.push({ id: `over-pieces:${run[0].id}`, entry: null, switches: run, mayPutAway: true });
    else cells.push(...run.map(alone));
    run = [];
  };
  for (const entry of entries) {
    if ((OVER_PIECES as readonly string[]).includes(entry.command.key)) {
      run.push(entry);
      continue;
    }
    endRun();
    cells.push(alone(entry));
  }
  endRun();
  return cells;
}

/** The key of the short name a command goes by under its mark, or null for one whose own name is short enough. */
export function shortNameKeyOf(command: string): string | null {
  return SHORT_NAMED.has(command) ? `app.fab.toolShort.${command}` : null;
}
