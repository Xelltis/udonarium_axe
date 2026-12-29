import { MenuSurface, ToolbarScene } from '@axe/domain/ui/menu-command';
import { MenuGroup, MenuItem, MenuLayout, MenuLayouts } from '@axe/domain/ui/menu-layout';

function item(command: string): MenuItem {
  return { id: command, command };
}

function group(id: string, icon: string, labelKey: string, commands: readonly string[]): MenuGroup {
  return { id, icon, labelKey, items: commands.map(item) };
}

/**
 * The drawer as it has always been.
 *
 * Who is here and what is being said come first, with the voice call where the build carries one
 * (a menu passes over a command its build does not hold), then the room and how this seat looks at the
 * table, the table's own tools gathered
 * under one entry, what the game is played with, and what is put in front of the table. Saving and
 * loading, the widgets and this screen's display follow, each a small menu of its own, then the AI,
 * and last of all the guide to everything the app can do, the way to have every button say what
 * it is and the way to report what went wrong. What came later to a small menu stands after what it has always held, so a hand that knows
 * the drawer finds everything where it was.
 *
 * Every command the drawer can hold is in it once, but for the ways of looking at the table one by one and
 * the choices of how it is shown from straight above, which the window of this seat's view sets and
 * which no menu comes with.
 */
const FAB: MenuLayout = {
  nodes: [
    item('peerMenu'),
    item('chat'),
    item('voiceCall'),
    item('roomSettings'),
    item('tabletopDisplay'),
    group('table', 'table_restaurant', 'app.fab.table', [
      'tableSetting',
      'scene',
      'mapEditor',
      'dungeonGenerator',
      'visualNovel',
      'firstPersonView',
      'ruler',
      'darkness',
      'fog',
      'groundBrush',
      'objectList',
      'partyList',
      'undo',
      'redo',
    ]),
    group('gameResources', 'backpack', 'app.fab.gameResources', [
      'inventory',
      'characterRoster',
      'buffManager',
      'statusAilment',
      'diceTableSetting',
      'handRail',
      'handOverview',
      'characterGenerator',
      'ownedCharacters',
      'npcBar',
      'targetList',
      'turnNext',
      'turnPrev',
      'releaseOwnership',
      'myDice',
      'minigames',
      'dungeonRun',
      'handout',
      'stagePlan',
      'schedule',
      'safety',
      'extensions',
    ]),
    group('media', 'movie', 'app.fab.media', [
      'images',
      'models',
      'jukebox',
      'cutIn',
      'effectLibrary',
      'battleCutIn',
      'scenarioText',
    ]),
    group('saveLoad', 'sd_storage', 'app.fab.saveLoad', [
      'save',
      'zipLoad',
      'importCharacter',
      'startRoomKeep',
      'startRoomForget',
      'roomSnapshot',
      'scenarioPack',
      'scenarioList',
      'shelf',
      'campaign',
      'documents',
      'replay',
    ]),
    group('widgets', 'widgets', 'app.fab.widgets', [
      'widgetPlToolbar',
      'widgetGmToolbar',
      'widgetClock',
      'widgetGameClock',
      'widgetProgressClocks',
      'widgetCompass',
      'widgetTurnBar',
      'widgetRecording',
      'widgetConnectionQuality',
      'widgetMiniPlayer',
      'widgetHotbar',
      'widgetPlaceDock',
      'widgetSeatView',
    ]),
    group('display', 'display_settings', 'app.fab.display', [
      'theme',
      'skin',
      'soundSettings',
      'motion',
      'turnFocus',
      'viewGather',
      'pieceActions',
      'switchMarks',
      'faintConcealed',
      'toolbarFollowsTurn',
      'renderLite',
      'tableQuality',
      'language',
      'wordSize',
      'denseLayout',
      'docking',
      'menuEditor',
      'panelLayouts',
      'useMobileLayout',
      'installApp',
      'nameLabels',
      'resourceBars',
      'buffs',
      'speechBubbles',
      'buffView',
      'buffIconSize',
    ]),
    item('aiLink'),
    item('aiGm'),
    item('featureGuide'),
    item('buttonGuide'),
    item('bugReport'),
  ],
};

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
    'dungeonRun',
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
