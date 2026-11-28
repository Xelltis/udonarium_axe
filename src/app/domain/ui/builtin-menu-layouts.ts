import { MenuSurface } from '@axe/domain/ui/menu-command';
import { MenuGroup, MenuItem, MenuLayout, MenuLayouts } from '@axe/domain/ui/menu-layout';

function item(command: string): MenuItem {
  return { id: command, command };
}

function group(
  id: string,
  icon: string,
  labelKey: string,
  commands: readonly string[],
  named: { testId?: string; menuTestId?: string } = {}
): MenuGroup {
  return { id, icon, labelKey, items: commands.map(item), ...named };
}

/**
 * The drawer as it has always been.
 *
 * Who is here and what is being said come first, then the room, the table's own tools gathered
 * under one entry, what the game is played with, and what is put in front of the table. Saving and
 * loading, the widgets and this seat's display follow, each a small menu of its own, and last of all
 * the guide to everything the app can do and the way to have every button say what it is.
 */
const FAB: MenuLayout = {
  nodes: [
    item('peerMenu'),
    item('chat'),
    item('roomSettings'),
    group('table', 'table_restaurant', 'app.fab.table', [
      'tableSetting',
      'scene',
      'mapEditor',
      'dungeonGenerator',
      'tabletopDisplay',
      'visualNovel',
      'firstPersonView',
      'ruler',
    ]),
    group('gameResources', 'backpack', 'app.fab.gameResources', [
      'inventory',
      'buffManager',
      'statusAilment',
      'diceTableSetting',
      'handRail',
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
    group(
      'saveLoad',
      'sd_storage',
      'app.fab.saveLoad',
      ['save', 'zipLoad', 'importCharacter', 'startRoomKeep', 'startRoomForget'],
      {
        testId: 'fab-save-load',
        menuTestId: 'save-load',
      }
    ),
    group(
      'widgets',
      'widgets',
      'app.fab.widgets',
      [
        'widgetPlToolbar',
        'widgetGmToolbar',
        'widgetClock',
        'widgetGameClock',
        'widgetCompass',
        'widgetRecording',
        'widgetConnectionQuality',
        'widgetMiniPlayer',
        'widgetHotbar',
        'widgetPlaceDock',
      ],
      { testId: 'fab-widgets', menuTestId: 'seat-widgets' }
    ),
    group(
      'display',
      'display_settings',
      'app.fab.display',
      [
        'viewMode',
        'theme',
        'skin',
        'soundSettings',
        'motion',
        'turnFocus',
        'pieceActions',
        'renderLite',
        'tableQuality',
        'language',
        'menuEditor',
        'useMobileLayout',
      ],
      { testId: 'fab-display', menuTestId: 'seat-display' }
    ),
    item('aiLink'),
    item('featureGuide'),
    item('buttonGuide'),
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
