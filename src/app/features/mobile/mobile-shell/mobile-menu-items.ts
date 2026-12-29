import { MenuEntryView, MenuNodeView } from '@axe/features/menu/menu-command.service';

/** What the small screen's menu does itself, there being no menu command for it. */
export type MobileOwnAction = 'place' | 'activePalette';

/** One tile of the small screen's menu: a menu command, or one of the things the menu does itself. */
export type MobileMenuTile =
  | { readonly kind: 'command'; readonly id: string; readonly entry: MenuEntryView }
  | {
      readonly kind: 'own';
      readonly id: string;
      readonly action: MobileOwnAction;
      readonly icon: string;
      readonly labelKey: string;
    };

/** A run of tiles under one heading, or under none for the tiles the menu leads with. */
export interface MobileMenuSection {
  readonly id: string;
  /** The heading as somebody named it, which wins over the key; null where there is none. */
  readonly title: string | null;
  /** The translation key of the heading; null for the section that leads the menu and has none. */
  readonly titleKey: string | null;
  readonly tiles: readonly MobileMenuTile[];
}

/**
 * What the small screen already has out of the menu, which the tiles therefore leave out: the
 * settings the foot of the menu has buttons of its own for, and the chat, which stands under the
 * table the whole time.
 */
export const MOBILE_FOOTER_COMMANDS: readonly string[] = ['theme', 'motion', 'renderLite', 'language', 'chat'];

/**
 * What the small screen's menu offered before it was drawn from the menus of the wide screen, by
 * command. Whatever of it this seat's menus do not hold is still offered, under a heading of its
 * own, so that arranging a menu on a wide screen never takes anything out of reach on a small one; and
 * so are the steps back and forward through what was done, which have keys on a wide screen alone.
 */
export const MOBILE_KEPT_COMMANDS: readonly string[] = [
  'featureGuide',
  'bugReport',
  'peerMenu',
  'tableSetting',
  'roomSettings',
  'tabletopDisplay',
  'images',
  'models',
  'jukebox',
  'soundSettings',
  'cutIn',
  'effectLibrary',
  'inventory',
  'targetList',
  'objectList',
  'partyList',
  'widgetProgressClocks',
  'darkness',
  'turnPrev',
  'turnNext',
  'mapEditor',
  'dungeonGenerator',
  'dungeonRun',
  'characterGenerator',
  'importCharacter',
  'roomSnapshot',
  'scenarioPack',
  'scenarioList',
  'handout',
  'stagePlan',
  'schedule',
  'safety',
  'extensions',
  'shelf',
  'campaign',
  'replay',
  'visualNovel',
  'handRail',
  'undo',
  'redo',
  'zipLoad',
  'save',
];

/** What a game master's tools gain on a small screen, where the bar that steps the turn is not drawn. */
export const MOBILE_TOOL_EXTRAS: readonly string[] = ['turnPrev', 'turnNext'];

/** What the menu is built from: each list already narrowed to what this seat is offered. */
export interface MobileMenuParts {
  /** What the menu does itself, which leads it after the guide to the features. */
  readonly own: readonly MobileMenuTile[];
  /** The guide to the features, which leads the menu wherever the seat keeps it; null if not offered. */
  readonly guide: MenuEntryView | null;
  /** The menu as this seat has it arranged, entries and small menus in order. */
  readonly menu: readonly MenuNodeView[];
  /** What a small menu of that arrangement is called. */
  readonly groupTitle: (group: { label: string | null; labelKey: string }) => {
    title: string | null;
    titleKey: string | null;
  };
  /** The tools of the seat's own role, in the order its toolbar has them, with the heading they go under. */
  readonly tools: readonly MenuEntryView[];
  readonly toolsTitleKey: string | null;
  /** What the menu offered before, in the order it offered it. */
  readonly kept: readonly MenuEntryView[];
  readonly keptTitleKey: string;
}

/**
 * The small screen's menu as sections of tiles, drawn from the same menus the wide screen draws.
 *
 * It leads with the guide to the features and what the menu does itself, then the entries standing
 * in the seat's menu, each of its small menus under its own name, the tools of the seat's role, and
 * last whatever the menu used to offer that none of those holds. A command is offered once, where
 * it comes first; one that draws itself on a toolbar, and one the small screen already has out of
 * the menu, is left out; a section left with nothing is left out with it.
 */
export function mobileMenuSections(parts: MobileMenuParts): MobileMenuSection[] {
  const shown = new Set<string>(MOBILE_FOOTER_COMMANDS);
  const take = (entries: readonly MenuEntryView[]): MobileMenuTile[] => {
    const tiles: MobileMenuTile[] = [];
    for (const entry of entries) {
      if (entry.custom !== null || shown.has(entry.command.key)) continue;
      shown.add(entry.command.key);
      tiles.push({ kind: 'command', id: entry.command.key, entry });
    }
    return tiles;
  };

  const sections: MobileMenuSection[] = [];
  const lead = [...take(parts.guide ? [parts.guide] : []), ...parts.own];
  const direct = take(parts.menu.filter((node): node is MenuEntryView => !('entries' in node)));
  sections.push({ id: 'lead', title: null, titleKey: null, tiles: [...lead, ...direct] });
  for (const node of parts.menu) {
    if (!('entries' in node)) continue;
    sections.push({ id: `menu:${node.id}`, ...parts.groupTitle(node), tiles: take(node.entries) });
  }
  sections.push({ id: 'tools', title: null, titleKey: parts.toolsTitleKey, tiles: take(parts.tools) });
  sections.push({ id: 'kept', title: null, titleKey: parts.keptTitleKey, tiles: take(parts.kept) });
  return sections.filter((section) => section.tiles.length > 0);
}
