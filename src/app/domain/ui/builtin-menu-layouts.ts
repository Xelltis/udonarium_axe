import {
  FEATURE_SECTION_ICONS,
  FEATURE_SECTIONS,
  featureEntriesIn,
  featureSectionKey,
} from '@axe/domain/ui/feature-catalog';
import { menuCommandFits, menuCommandOf, MenuSurface, ToolbarScene } from '@axe/domain/ui/menu-command';
import { MenuGroup, MenuItem, MenuLayout, MenuLayouts, MenuNode } from '@axe/domain/ui/menu-layout';

function item(command: string): MenuItem {
  return { id: command, command };
}

function group(id: string, icon: string, labelKey: string, commands: readonly string[]): MenuGroup {
  return { id, icon, labelKey, items: commands.map(item) };
}

/** What the menu keeps on its first lines, outside every group: what is opened in every session. */
const FAB_HEAD = ['peerMenu', 'chat', 'roomSettings'];

/** What the menu keeps on its last lines, outside every group: the way to the rest, and to the AI. */
const FAB_TAIL = ['aiLink', 'featureGuide', 'buttonGuide'];

/**
 * What no menu comes with, to be put on one by whoever wants it: the choices of how a table seen
 * from straight above is shown, which the tabletop display sets.
 */
const ON_NO_MENU = ['topDownNorthUp', 'topDownBare', 'topDownLabelsBelow'];

/**
 * The menu as it comes, made from the guide to the features rather than listed by hand.
 *
 * Its groups are the guide's sections, in the guide's order and under the guide's names, and a
 * command goes in the group of the section its entry stands in, so each is found under the same
 * heading in the menu, in the guide and in the manual. Every command a menu can hold is in it once,
 * but for what no menu comes with, though a seat is still shown only what it is offered. A section
 * left with one command stands as that command rather than as a group of one, and one left with none
 * is left out.
 */
function fabLayout(): MenuLayout {
  const kept = new Set([...FAB_HEAD, ...FAB_TAIL, ...ON_NO_MENU]);
  const sections = FEATURE_SECTIONS.flatMap((section): MenuNode[] => {
    const commands = featureEntriesIn(section)
      .flatMap((entry) => entry.commands)
      .filter((key) => !kept.has(key) && menuCommandFits(menuCommandOf(key)!, 'fab'));
    if (commands.length === 0) return [];
    if (commands.length === 1) return [item(commands[0])];
    return [group(section, FEATURE_SECTION_ICONS[section], featureSectionKey(section), commands)];
  });
  return { nodes: [...FAB_HEAD.map(item), ...sections, ...FAB_TAIL.map(item)] };
}

const FAB: MenuLayout = fabLayout();

/** The master's bar as it has always been, the things that draw themselves among it. */
const GM_TOOLBAR: MenuLayout = {
  nodes: [
    item('objectList'),
    item('npcBar'),
    item('partyList'),
    item('inventory'),
    item('targetList'),
    item('scene'),
    item('darkness'),
    item('fog'),
    item('groundBrush'),
    item('ruler'),
    item('firstPersonShare'),
    item('nameLabels'),
    item('resourceBars'),
    item('buffs'),
    item('speechBubbles'),
    item('releaseOwnership'),
    item('turnIndicator'),
    item('persona'),
    item('npcBarShelf'),
  ],
};

/** A player's bar as it has always been. */
const PL_TOOLBAR: MenuLayout = {
  nodes: [
    item('ownedCharacters'),
    item('inventory'),
    item('targetList'),
    item('rangeShortcut'),
    item('ruler'),
    item('firstPerson'),
    item('nameLabels'),
    item('resourceBars'),
    item('buffs'),
    item('speechBubbles'),
    item('buffView'),
    item('buffIconSize'),
    item('turnIndicator'),
    item('activeCharacter'),
  ],
};

/**
 * The chat tools as they have always stood over a line: the answers people reach for most, the
 * marks they keep, and what the speaker does to their own line.
 */
const CHAT_TOOLS_ROW: MenuLayout = {
  nodes: [
    item('chat:reply'),
    item('chat:quote'),
    item('chat:react'),
    item('chat:bookmark'),
    item('chat:edit'),
    item('chat:delete'),
  ],
};

/** The lineup of a scene: the tools named, in order. */
function lineup(...commands: string[]): MenuLayout {
  return { nodes: commands.map((command) => item(command)) };
}

/**
 * The master's bar turned to each scene of play. Between them they hold everything the bar itself
 * holds, so a master who works by scene loses nothing the bar offered; whose turn it is stands in
 * every one, drawn while the turn order runs.
 */
const GM_SCENES: Readonly<Record<ToolbarScene, MenuLayout>> = {
  prepare: lineup(
    'objectList',
    'scene',
    'tableSetting',
    'mapEditor',
    'dungeonGenerator',
    'groundBrush',
    'images',
    'models',
    'importCharacter',
    'turnIndicator'
  ),
  play: lineup(
    'npcBar',
    'partyList',
    'inventory',
    'targetList',
    'ruler',
    'darkness',
    'fog',
    'scenarioText',
    'releaseOwnership',
    'turnIndicator',
    'persona',
    'npcBarShelf'
  ),
  battle: lineup(
    'targetList',
    'ruler',
    'effectLibrary',
    'battleCutIn',
    'buffManager',
    'statusAilment',
    'inventory',
    'nameLabels',
    'resourceBars',
    'buffs',
    'speechBubbles',
    'turnIndicator'
  ),
  stage: lineup(
    'scene',
    'jukebox',
    'cutIn',
    'effectLibrary',
    'battleCutIn',
    'visualNovel',
    'firstPersonShare',
    'turnIndicator'
  ),
};

/** A player's bar turned to each scene of play, holding between them everything the bar itself holds. */
const PL_SCENES: Readonly<Record<ToolbarScene, MenuLayout>> = {
  prepare: lineup('ownedCharacters', 'characterGenerator', 'importCharacter', 'myDice', 'images', 'turnIndicator'),
  play: lineup('ownedCharacters', 'inventory', 'ruler', 'handRail', 'firstPerson', 'turnIndicator', 'activeCharacter'),
  battle: lineup(
    'rangeShortcut',
    'targetList',
    'ruler',
    'effectLibrary',
    'buffManager',
    'nameLabels',
    'resourceBars',
    'buffs',
    'speechBubbles',
    'buffView',
    'buffIconSize',
    'turnIndicator',
    'activeCharacter'
  ),
  stage: lineup('effectLibrary', 'battleCutIn', 'visualNovel', 'jukebox', 'turnIndicator'),
};

/**
 * How each menu is arranged before anybody has arranged it.
 *
 * A screen that has never been told otherwise draws these, and putting a menu back the way it came
 * writes them again. They are also what the arrangement of a menu is measured against: a screen
 * that has emptied one keeps it empty, since having said nothing and having said none are not the
 * same thing.
 */
export const DEFAULT_MENU_LAYOUTS: MenuLayouts = {
  fab: FAB,
  gmToolbar: GM_TOOLBAR,
  plToolbar: PL_TOOLBAR,
  chatTools: CHAT_TOOLS_ROW,
  gmPrepare: GM_SCENES.prepare,
  gmPlay: GM_SCENES.play,
  gmBattle: GM_SCENES.battle,
  gmStage: GM_SCENES.stage,
  plPrepare: PL_SCENES.prepare,
  plPlay: PL_SCENES.play,
  plBattle: PL_SCENES.battle,
  plStage: PL_SCENES.stage,
};

/** A fresh copy of the way a menu came, for a screen about to change it. */
export function defaultMenuLayout(surface: MenuSurface): MenuLayout {
  const layout = DEFAULT_MENU_LAYOUTS[surface];
  return {
    nodes: layout.nodes.map((node) =>
      'items' in node ? { ...node, items: node.items.map((held) => ({ ...held })) } : { ...node }
    ),
  };
}
