import { ShortcutScope } from '@axe/domain/ui/keyboard-shortcuts';
import { MenuAudience } from '@axe/domain/ui/menu-command';

/** Where the manual is published, which every entry's page is read from. */
export const MANUAL_URL = 'https://xelltis.github.io/udonarium_axe/manual/';

/**
 * The scenes of play the features are gathered under, in the order they are listed. They are the
 * groups the manual's own list of pages is cut into and the groups the menu comes with, so a feature
 * is found under the same heading in the menu, in the guide and on the site.
 */
export const FEATURE_SECTIONS = [
  'basics',
  'room',
  'character',
  'tableObjects',
  'environment',
  'movement',
  'chat',
  'media',
  'gmTools',
  'records',
  'screenSettings',
] as const;

export type FeatureSection = (typeof FEATURE_SECTIONS)[number];

/** A line of the list of keys, named by where it is answered and what it is called there. */
export interface FeatureShortcut {
  readonly scope: ShortcutScope;
  readonly id: string;
}

/**
 * One thing the app can do, as the guide to its features lists it.
 *
 * Its name, what it is for, the words it is also found by and, where it has one, the way to it that
 * no menu shows are written in the translations under `feature.featureGuide.entry.<id>`.
 */
export interface FeatureEntry {
  /** Tells the entry apart from every other, and names its texts in the translations. */
  readonly id: string;
  readonly section: FeatureSection;
  readonly icon: string;
  /** Who it is for. An entry for the master alone is still listed to everyone, marked as theirs. */
  readonly audience: MenuAudience;
  /**
   * The menu commands it stands for, by key. Those that can be pressed are offered beside the entry;
   * those that draw their own thing on a toolbar are named here only so that no command is left
   * out of the guide.
   */
  readonly commands: readonly string[];
  /** Its page of the manual, with the heading on the page after a `#` where it has one of its own. */
  readonly manual: string | null;
  /**
   * Whether the translations hold a way to it that the menus do not show: a press on the table, a
   * button inside a panel, something typed in chat. An entry with no command to press has to have one.
   */
  readonly hasWay: boolean;
  /** The key that brings it out, as the list of keys writes it. */
  readonly shortcut: FeatureShortcut | null;
  /** The tile of the dock of things to place that makes it, by the name the table's create menu gives it. */
  readonly dock: string | null;
  /**
   * Where the translations hold its texts: `feature.featureGuide.entry.<id>`, but for a feature a
   * build may leave out, whose words are its own and come with it, as the voice call's.
   */
  readonly words: string;
}

type EntryOptions = {
  audience?: MenuAudience;
  commands?: readonly string[];
  manual?: string | null;
  way?: boolean;
  shortcut?: readonly [ShortcutScope, string];
  dock?: string;
  words?: string;
};

function entry(section: FeatureSection, id: string, icon: string, options: EntryOptions = {}): FeatureEntry {
  const { audience = 'anyone', commands = [], manual = null, way = false, shortcut, dock = null } = options;
  const words = options.words ?? `feature.featureGuide.entry.${id}`;
  return {
    id,
    section,
    icon,
    audience,
    commands,
    manual,
    hasWay: way,
    shortcut: shortcut ? { scope: shortcut[0], id: shortcut[1] } : null,
    dock,
    words,
  };
}

/**
 * Everything the app can do, each thing once.
 *
 * The guide to the features and the search that opens over the screen are both drawn from this, so
 * they never list different things. A test holds it to the table of menu commands and to the
 * manual's list of pages: a command or a page added without an entry here fails, which is what
 * keeps the guide whole as the app grows.
 */
export const FEATURE_CATALOG: readonly FeatureEntry[] = [
  entry('basics', 'featureGuide', 'manage_search', {
    commands: ['featureGuide'],
    manual: 'screen#機能ガイド',
    way: true,
    shortcut: ['global', 'featureSearch'],
  }),
  entry('basics', 'fabMenu', 'menu', { manual: 'screen', way: true }),
  entry('basics', 'buttonGuide', 'help_outline', {
    commands: ['buttonGuide'],
    manual: 'screen',
    shortcut: ['global', 'guide'],
  }),
  entry('basics', 'shortcuts', 'keyboard', { manual: 'shortcuts', way: true }),
  entry('basics', 'bugReport', 'bug_report', { commands: ['bugReport'], manual: 'bug-report' }),
  entry('basics', 'objects', 'open_with', { manual: 'objects', way: true }),
  entry('basics', 'undo', 'undo', {
    audience: 'playing',
    commands: ['undo', 'redo'],
    manual: 'objects#undo',
    shortcut: ['tabletop', 'undo'],
  }),
  entry('basics', 'viewpoint', '3d_rotation', { manual: 'tabletop', way: true }),
  entry('basics', 'panels', 'tab', { manual: 'tabletop#panel-tabs', way: true }),
  entry('basics', 'panelDock', 'view_sidebar', { manual: 'screen#panel-dock', way: true }),
  entry('basics', 'plToolbar', 'person', {
    audience: 'player',
    commands: ['widgetPlToolbar', 'ownedCharacters', 'activeCharacter'],
    manual: 'pl-tools',
  }),
  entry('basics', 'gmToolbar', 'shield', {
    audience: 'gameMaster',
    commands: ['widgetGmToolbar', 'npcBar', 'npcBarShelf', 'persona', 'releaseOwnership'],
    manual: 'roles',
  }),
  entry('basics', 'toolbarScenes', 'swap_horiz', {
    audience: 'playing',
    commands: ['toolbarFollowsTurn'],
    manual: 'screen#toolbar-scenes',
    way: true,
  }),
  entry('basics', 'hotbar', 'apps', {
    audience: 'playing',
    commands: ['widgetHotbar'],
    manual: 'hotbar',
    way: true,
  }),
  entry('basics', 'seatView', 'view_in_ar', {
    commands: [
      'tabletopDisplay',
      'seatViewPerspective',
      'seatViewIsometric',
      'seatViewFlat',
      'seatViewTabletop',
      'seatViewFollow',
      'widgetSeatView',
    ],
    manual: 'tabletop#seat-view',
    way: true,
  }),
  entry('basics', 'tabletopDisplay', 'tablet', { manual: 'tabletop-display', way: true }),

  entry('room', 'rooms', 'people', { commands: ['peerMenu'], manual: 'rooms' }),
  entry('room', 'roles', 'manage_accounts', { manual: 'roles', way: true }),
  entry('room', 'disclosure', 'lock', {
    audience: 'playing',
    manual: 'disclosure',
    way: true,
    shortcut: ['tabletop', 'disclosure'],
  }),
  entry('room', 'roomSettings', 'room_preferences', { commands: ['roomSettings'], manual: 'room-settings' }),
  entry('room', 'connection', 'wifi_off', { manual: 'connection', way: true }),
  entry('room', 'handheld', 'smartphone', { manual: 'phone-screen', way: true }),
  entry('room', 'playByPost', 'mark_email_unread', { manual: 'play-by-post', way: true }),
  entry('room', 'safety', 'health_and_safety', { commands: ['safety'], manual: 'safety', way: true }),

  entry('character', 'character', 'person_add_alt', {
    audience: 'playing',
    commands: ['characterGenerator'],
    manual: 'character',
    way: true,
  }),
  entry('character', 'sheet', 'assignment', { manual: 'data-element', way: true }),
  entry('character', 'portraits', 'photo_library', { manual: 'character#portrait-order', way: true }),
  entry('character', 'inventory', 'folder_shared', { commands: ['inventory'], manual: 'inventory' }),
  entry('character', 'characterRoster', 'recent_actors', {
    commands: ['characterRoster'],
    manual: 'character#卓上のキャラクター',
  }),
  entry('character', 'characterImport', 'person_add', {
    audience: 'playing',
    commands: ['importCharacter'],
    manual: 'character-import',
  }),
  entry('character', 'buff', 'timeline', {
    audience: 'playing',
    commands: ['buffManager'],
    manual: 'buff',
    way: true,
  }),
  entry('character', 'statusAilment', 'list_alt', {
    commands: ['statusAilment'],
    manual: 'buff#状態異常を登録して表から付ける',
  }),
  entry('character', 'turnOrder', 'hourglass_top', {
    commands: ['turnIndicator', 'turnNext', 'turnPrev', 'turnFocus', 'widgetTurnBar'],
    manual: 'turn-order',
    way: true,
  }),
  entry('character', 'viewGather', 'filter_center_focus', {
    commands: ['viewGather'],
    manual: 'character#コンテキストメニュー',
    way: true,
  }),
  entry('character', 'remoteController', 'settings_remote', {
    audience: 'playing',
    manual: 'character',
    way: true,
  }),
  entry('character', 'targets', 'my_location', {
    commands: ['targetList'],
    manual: 'shortcuts',
    way: true,
    shortcut: ['tabletop', 'target'],
  }),

  entry('tableObjects', 'placeDock', 'add_circle', {
    audience: 'maker',
    commands: ['widgetPlaceDock'],
    manual: 'tabletop#place-dock',
    way: true,
  }),
  entry('tableObjects', 'cards', 'style', {
    audience: 'playing',
    commands: ['handRail', 'handOverview'],
    manual: 'cards',
    way: true,
    dock: 'trump',
  }),
  entry('tableObjects', 'dice', 'casino', {
    audience: 'playing',
    commands: ['myDice'],
    manual: 'dice',
    way: true,
    dock: 'dice',
  }),
  entry('tableObjects', 'minigames', 'toll', { commands: ['minigames', 'chohan', 'sicbo'], manual: 'minigame' }),
  entry('tableObjects', 'dungeonRun', 'fort', { audience: 'playing', commands: ['dungeonRun'], manual: 'dungeon-run' }),
  entry('tableObjects', 'dungeonFight', 'gavel', { audience: 'playing', manual: 'dungeon-fight', way: true }),
  entry('tableObjects', 'dungeonMagic', 'auto_awesome', { audience: 'playing', manual: 'dungeon-magic', way: true }),
  entry('tableObjects', 'notes', 'sticky_note_2', { audience: 'playing', manual: 'notes', way: true, dock: 'note' }),
  entry('tableObjects', 'range', 'radar', {
    audience: 'playing',
    commands: ['rangeShortcut'],
    manual: 'range',
    way: true,
    dock: 'range',
  }),
  entry('tableObjects', 'ruler', 'straighten', {
    audience: 'playing',
    commands: ['ruler'],
    manual: 'ruler',
    shortcut: ['tabletop', 'ruler'],
  }),
  entry('tableObjects', 'terrain', 'terrain', {
    audience: 'boardEditor',
    manual: 'terrain',
    way: true,
    dock: 'terrain',
  }),
  entry('tableObjects', 'models', 'view_in_ar', { commands: ['models'], manual: 'models' }),
  entry('tableObjects', 'mapMask', 'texture', {
    audience: 'boardEditor',
    manual: 'map-mask',
    way: true,
    dock: 'mask',
  }),
  entry('tableObjects', 'floorPicture', 'wallpaper', {
    audience: 'boardEditor',
    manual: 'floor-picture',
    way: true,
    dock: 'floorPicture',
  }),
  entry('tableObjects', 'whiteBoard', 'draw', {
    audience: 'playing',
    manual: 'white-board',
    way: true,
    dock: 'whiteBoard',
  }),
  entry('tableObjects', 'castPlace', 'groups', {
    audience: 'playing',
    manual: 'cast-place',
    way: true,
    dock: 'castPlace',
  }),

  entry('environment', 'tableSetting', 'layers', { commands: ['tableSetting'], manual: 'table-setting' }),
  entry('environment', 'vision', 'bedtime', {
    commands: ['darkness', 'fog'],
    manual: 'vision-lighting',
    way: true,
  }),
  entry('environment', 'ambience', 'thunderstorm', { manual: 'map-effects#環境エフェクト', way: true }),
  entry('environment', 'water', 'water', { audience: 'boardEditor', manual: 'water', way: true }),
  entry('environment', 'groundBrush', 'landscape', {
    audience: 'gameMaster',
    commands: ['groundBrush'],
    manual: 'ground',
  }),
  entry('environment', 'gameClock', 'wb_twilight', {
    commands: ['widgetGameClock'],
    manual: 'screen#ゲーム内時間',
  }),
  entry('environment', 'progressClock', 'data_usage', {
    commands: ['widgetProgressClocks'],
    manual: 'screen#進行度の時計',
  }),
  entry('environment', 'switch', 'toggle_on', {
    commands: ['switchMarks', 'faintConcealed'],
    manual: 'switch',
    way: true,
  }),

  entry('movement', 'moveRange', 'directions_walk', { manual: 'move-range', way: true }),
  entry('movement', 'engagementZone', 'adjust', { manual: 'engagement-zone', way: true }),
  entry('movement', 'ride', 'directions_car', { audience: 'playing', manual: 'ride', way: true }),
  entry('movement', 'party', 'group_work', {
    audience: 'gameMaster',
    commands: ['partyList'],
    manual: 'party',
  }),
  entry('movement', 'firstPerson', 'visibility', {
    audience: 'playing',
    commands: ['firstPersonView', 'firstPerson', 'firstPersonShare'],
    manual: 'dungeondry-master',
  }),

  entry('chat', 'chat', 'speaker_notes', { commands: ['chat'], manual: 'chat' }),
  entry('chat', 'chatSyntax', 'code', { audience: 'playing', manual: 'chat-syntax', way: true }),
  entry('chat', 'chatTools', 'add_reaction', { manual: 'chat#発言の操作', way: true }),
  entry('chat', 'chatSearch', 'search', {
    manual: 'chat#発言を探す',
    way: true,
    shortcut: ['chat', 'search'],
  }),
  entry('chat', 'bookmarks', 'bookmark_add', { manual: 'chat#しおり', way: true }),
  entry('chat', 'chatTranslation', 'translate', { manual: 'chat#translate', way: true }),
  entry('chat', 'stamps', 'emoji_emotions', { audience: 'playing', manual: 'chat#スタンプを送る', way: true }),
  entry('chat', 'balloonShapes', 'chat_bubble', { audience: 'playing', manual: 'chat#balloon-shape', way: true }),
  entry('chat', 'streamChat', 'forum', { manual: 'chat#ストリームチャットウィジェット', way: true }),
  entry('chat', 'dicebot', 'calculate', {
    commands: ['diceTableSetting'],
    manual: 'dicebot',
    way: true,
  }),
  entry('chat', 'chatPalette', 'view_list', { audience: 'playing', manual: 'chat-palette', way: true }),
  entry('chat', 'schedule', 'event', { commands: ['schedule'], manual: 'schedule', way: true }),
  entry('chat', 'vote', 'how_to_vote', { audience: 'playing', manual: 'vote', way: true }),
  entry('chat', 'alarm', 'alarm', { audience: 'playing', manual: 'alarm', way: true }),
  ...(AXE_EXPERIMENTAL_VOICE
    ? [
        entry('chat', 'voiceCall', 'headset_mic', {
          audience: 'caller',
          commands: ['voiceCall'],
          manual: 'voice-call',
          way: true,
          words: 'voice.guide',
        }),
      ]
    : []),

  entry('media', 'images', 'photo_library', { commands: ['images'], manual: 'images' }),
  entry('media', 'jukebox', 'queue_music', { commands: ['jukebox', 'widgetMiniPlayer'], manual: 'jukebox' }),
  entry('media', 'djDeck', 'album', { audience: 'playing', manual: 'dj-deck', way: true }),
  entry('media', 'soundSettings', 'volume_up', { commands: ['soundSettings'], manual: 'sound-settings' }),
  entry('media', 'cutIn', 'slideshow', { commands: ['cutIn'], manual: 'cut-in' }),
  entry('media', 'effects', 'auto_awesome', {
    audience: 'playing',
    commands: ['effectLibrary'],
    manual: 'map-effects',
    way: true,
  }),
  entry('media', 'battleCutIn', 'sports_martial_arts', { commands: ['battleCutIn'], manual: 'battle-cut-in' }),
  entry('media', 'visualNovel', 'auto_stories', { commands: ['visualNovel'], manual: 'visual-novel' }),
  entry('media', 'streamingOverlay', 'live_tv', { manual: 'roles', way: true }),

  entry('gmTools', 'objectList', 'category', {
    audience: 'gameMaster',
    commands: ['objectList'],
    manual: 'gm-object-list',
  }),
  entry('gmTools', 'scene', 'theaters', { audience: 'gameMaster', commands: ['scene'], manual: 'scene' }),
  entry('gmTools', 'scenarioText', 'menu_book', {
    audience: 'gameMaster',
    commands: ['scenarioText'],
    manual: 'scenario-text',
  }),
  entry('gmTools', 'handout', 'mail_lock', { commands: ['handout'], manual: 'handout', way: true }),
  entry('gmTools', 'stagePlan', 'view_timeline', { commands: ['stagePlan'], manual: 'stage-plan', way: true }),
  entry('gmTools', 'mapEditor', 'architecture', {
    audience: 'gameMaster',
    commands: ['mapEditor'],
    manual: 'map-editor',
  }),
  entry('gmTools', 'mapRooms', 'cottage', { audience: 'gameMaster', manual: 'map-editor-build', way: true }),
  entry('gmTools', 'terrainShelf', 'chair', { audience: 'playing', manual: 'map-editor#table-shelf', way: true }),
  entry('gmTools', 'mapGenerator', 'map', {
    audience: 'gameMaster',
    commands: ['dungeonGenerator'],
    manual: 'map-generator',
  }),
  entry('gmTools', 'aiLink', 'smart_toy', { commands: ['aiLink'], manual: 'ai-link' }),
  entry('gmTools', 'aiGm', 'support_agent', { audience: 'gameMaster', commands: ['aiGm'], manual: 'ai-gm' }),
  entry('gmTools', 'aiLinkReference', 'terminal', { manual: 'ai-link-reference', way: true }),

  entry('records', 'saveLoad', 'save', { commands: ['save', 'zipLoad'], manual: 'save-load' }),
  entry('records', 'startRoom', 'home', {
    commands: ['startRoomKeep', 'startRoomForget'],
    manual: 'save-load#start-room',
  }),
  entry('records', 'roomSnapshot', 'history', { commands: ['roomSnapshot'], manual: 'save-load#自動保存' }),
  entry('records', 'campaign', 'auto_stories', { commands: ['campaign'], manual: 'campaign', way: true }),
  entry('records', 'shelf', 'shelves', { commands: ['shelf'], manual: 'shelf', audience: 'playing' }),
  entry('records', 'scenarioList', 'travel_explore', {
    commands: ['scenarioList'],
    manual: 'scenario-link#list',
  }),
  entry('records', 'scenarioLink', 'share', { audience: 'gameMaster', manual: 'scenario-link', way: true }),
  entry('records', 'yoki', 'event_available', { audience: 'gameMaster', manual: 'yoki', way: true }),
  entry('records', 'documents', 'menu_book', { commands: ['documents'], manual: 'documents' }),
  entry('records', 'scenarioPack', 'library_add', {
    commands: ['scenarioPack'],
    manual: 'save-load#シナリオの部品',
    audience: 'playing',
  }),
  entry('records', 'replay', 'movie_filter', { commands: ['replay', 'widgetRecording'], manual: 'replay' }),
  entry('records', 'mapImport', 'architecture', { audience: 'playing', manual: 'map-import', way: true }),
  entry('records', 'roomImport', 'move_to_inbox', { audience: 'playing', manual: 'room-import', way: true }),

  entry('screenSettings', 'theme', 'palette', { commands: ['theme', 'skin', 'motion'], manual: 'theme' }),
  entry('screenSettings', 'wordSize', 'format_size', { commands: ['wordSize'], manual: 'screen#word-size' }),
  entry('screenSettings', 'rendering', 'speed', { commands: ['renderLite', 'tableQuality'], manual: 'screen' }),
  entry('screenSettings', 'denseLayout', 'density_small', { commands: ['denseLayout'], manual: 'screen#dense-layout' }),
  entry('screenSettings', 'docking', 'view_sidebar', { commands: ['docking'], manual: 'screen#dock-off' }),
  entry('screenSettings', 'language', 'translate', { commands: ['language'], manual: 'screen' }),
  entry('screenSettings', 'pieceOverlays', 'label', {
    commands: ['nameLabels', 'resourceBars', 'buffs', 'speechBubbles', 'pieceActions', 'buffView', 'buffIconSize'],
    manual: 'pl-tools#リソースバーとバフを隠す',
  }),
  entry('screenSettings', 'topDownLook', 'north', {
    commands: ['topDownNorthUp', 'topDownBare', 'topDownLabelsBelow'],
    manual: 'tabletop#top-down-look',
    way: true,
  }),
  entry('screenSettings', 'widgets', 'widgets', {
    commands: ['widgetClock', 'widgetCompass', 'widgetConnectionQuality'],
    manual: 'screen#ウィジェット',
  }),
  entry('screenSettings', 'menuEditor', 'tune', {
    commands: ['menuEditor'],
    manual: 'screen#メニューを自分で組む',
    way: true,
  }),
  entry('screenSettings', 'panelLayouts', 'view_quilt', {
    commands: ['panelLayouts'],
    manual: 'screen#ウィンドウの配置を保存する',
  }),
  entry('screenSettings', 'installApp', 'add_to_home_screen', {
    commands: ['installApp'],
    manual: 'install',
    way: true,
  }),
  entry('screenSettings', 'mobile', 'smartphone', { commands: ['useMobileLayout'], manual: 'mobile', way: true }),
];

const BY_ID: ReadonlyMap<string, FeatureEntry> = new Map(FEATURE_CATALOG.map((held) => [held.id, held]));

/** The entry that goes by this name, or null where the guide lists no such thing. */
export function featureEntryOf(id: string): FeatureEntry | null {
  return BY_ID.get(id) ?? null;
}

/** The entries of one section, in the order the catalog lists them. */
export function featureEntriesIn(section: FeatureSection): FeatureEntry[] {
  return FEATURE_CATALOG.filter((held) => held.section === section);
}

/** The translation key of one of an entry's texts. */
export function featureTextKey(id: string, text: 'name' | 'summary' | 'way' | 'keywords'): string {
  return `${BY_ID.get(id)?.words ?? `feature.featureGuide.entry.${id}`}.${text}`;
}

/** The translation key of a section's heading. */
export function featureSectionKey(section: FeatureSection): string {
  return `feature.featureGuide.section.${section}`;
}

/** The mark a section is drawn by where it stands as a group of the menu. */
export const FEATURE_SECTION_ICONS: Readonly<Record<FeatureSection, string>> = {
  basics: 'touch_app',
  room: 'meeting_room',
  character: 'person',
  tableObjects: 'category',
  environment: 'landscape',
  movement: 'directions_run',
  chat: 'casino',
  media: 'movie',
  gmTools: 'shield',
  records: 'sd_storage',
  screenSettings: 'display_settings',
};

/** The page of the manual, without the heading on it, that an entry's link names. */
export function manualPageOf(manual: string): string {
  return manual.split('#')[0];
}

/** Where an entry's page of the manual is read, or null for an entry the manual has no page for. */
export function manualUrlOf(entry: FeatureEntry): string | null {
  if (entry.manual === null) return null;
  const [page, heading] = entry.manual.split('#');
  return heading ? `${MANUAL_URL}${page}#${encodeURIComponent(heading)}` : `${MANUAL_URL}${page}`;
}
