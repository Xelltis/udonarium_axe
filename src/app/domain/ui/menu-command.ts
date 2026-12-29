import { PeerRole } from '@axe/domain/peer/peer-role';
import { RoomPanelName } from '@axe/domain/ui/room-panel';

/**
 * The scenes of play a toolbar can be turned to, each with a lineup of its own: getting the table
 * ready, running the session, a fight, and staging.
 */
export const TOOLBAR_SCENES = ['prepare', 'play', 'battle', 'stage'] as const;

export type ToolbarScene = (typeof TOOLBAR_SCENES)[number];

/**
 * The menus somebody can arrange: the drawer, the two toolbars, the chat tools, the row of buttons
 * over a line said in chat that the pointer resting on the line brings out, and each toolbar's
 * lineup for each scene of play.
 */
export const MENU_SURFACES = [
  'fab',
  'gmToolbar',
  'plToolbar',
  'chatTools',
  'gmPrepare',
  'gmPlay',
  'gmBattle',
  'gmStage',
  'plPrepare',
  'plPlay',
  'plBattle',
  'plStage',
] as const;

export type MenuSurface = (typeof MENU_SURFACES)[number];

/** The menus that are not a lineup of another: the drawer, the two toolbars and the chat tools. */
export type BaseMenuSurface = 'fab' | 'gmToolbar' | 'plToolbar' | 'chatTools';

/** A toolbar, of which each scene of play has a lineup. */
export type ToolbarSurface = 'gmToolbar' | 'plToolbar';

const SCENE_SURFACES: Readonly<Record<ToolbarSurface, Readonly<Record<ToolbarScene, MenuSurface>>>> = {
  gmToolbar: { prepare: 'gmPrepare', play: 'gmPlay', battle: 'gmBattle', stage: 'gmStage' },
  plToolbar: { prepare: 'plPrepare', play: 'plPlay', battle: 'plBattle', stage: 'plStage' },
};

/** The lineup a toolbar draws for a scene of play. */
export function sceneSurfaceOf(toolbar: ToolbarSurface, scene: ToolbarScene): MenuSurface {
  return SCENE_SURFACES[toolbar][scene];
}

/** The lineup a toolbar draws turned to the whole of itself, which is its own, or to one scene of play. */
export function toolbarLineupOf(toolbar: ToolbarSurface, turnedTo: 'all' | ToolbarScene): MenuSurface {
  return turnedTo === 'all' ? toolbar : sceneSurfaceOf(toolbar, turnedTo);
}

/** The toolbar a menu is the whole of or a lineup of, or null for a menu that is no toolbar's. */
export function toolbarOfSurface(surface: MenuSurface): ToolbarSurface | null {
  const base = baseMenuSurfaceOf(surface);
  return base === 'gmToolbar' || base === 'plToolbar' ? base : null;
}

/** The scene of play a menu is the lineup for, or null for a menu that is not a lineup of a scene. */
export function sceneOfSurface(surface: MenuSurface): ToolbarScene | null {
  for (const scenes of Object.values(SCENE_SURFACES)) {
    for (const scene of TOOLBAR_SCENES) if (scenes[scene] === surface) return scene;
  }
  return null;
}

/**
 * The menu a menu is a lineup of: a toolbar for one of its scenes, and itself for any other. A
 * lineup holds what its toolbar may hold, and is arranged by whoever has that toolbar.
 */
export function baseMenuSurfaceOf(surface: MenuSurface): BaseMenuSurface {
  if (surface === 'fab' || surface === 'gmToolbar' || surface === 'plToolbar' || surface === 'chatTools') {
    return surface;
  }
  return surface.startsWith('gm') ? 'gmToolbar' : 'plToolbar';
}

/**
 * Whether a menu on this surface can hold small menus of its own.
 *
 * Only the drawer has room to open one beside itself. A bar of buttons draws what a small menu
 * holds in the bar instead, so putting one there gains nothing and loses the grouping.
 */
export function menuSurfaceTakesGroups(surface: MenuSurface): boolean {
  return baseMenuSurfaceOf(surface) === 'fab';
}

/**
 * Who a command is offered to.
 *
 * `playing` is everyone at the table but those watching; `player` is the players alone, for the
 * things a master has their own of; `boardEditor` is whoever may change the board, which is everyone
 * playing but a player where the room keeps the board to the game master; `maker` is whoever may make
 * things on the table, which is everyone playing but a player where the room offers players nothing to
 * make; `caller` is everyone, watching or not, in a room that carries the voice call.
 */
export type MenuAudience = 'anyone' | 'playing' | 'player' | 'gameMaster' | 'boardEditor' | 'maker' | 'caller';

/**
 * The seat a menu is offered to: the role it holds, and what the room lets it do past what the role
 * may, as `RolePermissionService.menuSeat` reads them.
 */
export interface MenuSeat {
  readonly role: PeerRole;
  /** Whether the room lets the seat change the board (`RolePermissionService.canEditBoard`). */
  readonly editsBoard: boolean;
  /** Whether the room lets the seat make anything on the table (`RolePermissionService.canMakeAnything`). */
  readonly makes: boolean;
  /** Whether the room carries the voice call, which every seat may join (`ServerFeaturesService.carriesVoice`). */
  readonly calls: boolean;
}

/** The things switched on and off, each named by what it switches. */
export const MENU_TOGGLES = [
  'visualNovel',
  'handRail',
  'darkness',
  'fog',
  'groundBrush',
  'ruler',
  'nameLabels',
  'resourceBars',
  'buffs',
  'speechBubbles',
  'pieceActions',
  'switchMarks',
  'faintConcealed',
  'toolbarFollowsTurn',
  'viewGather',
  'npcBar',
  'topDownNorthUp',
  'topDownBare',
  'topDownLabelsBelow',
  'denseLayout',
  'docking',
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
  'widgetTurnBar',
  'widgetProgressClocks',
  'widgetSeatView',
] as const;

export type MenuToggleName = (typeof MENU_TOGGLES)[number];

/**
 * The settings that move on to their next choice when pressed, rather than having an off; the language,
 * with more choices than anybody would press through, offers them in a menu.
 */
export const MENU_CYCLES = [
  'theme',
  'wordSize',
  'motion',
  'turnFocus',
  'renderLite',
  'tableQuality',
  'language',
  'buffView',
  'buffIconSize',
] as const;

export type MenuCycleName = (typeof MENU_CYCLES)[number];

/** The things that simply happen when pressed. */
export const MENU_ACTS = [
  'save',
  'zipLoad',
  'importCharacter',
  'startRoomKeep',
  'startRoomForget',
  'installApp',
  'useMobileLayout',
  'turnNext',
  'turnPrev',
  'releaseOwnership',
  'buttonGuide',
  'firstPersonView',
  'seatViewPerspective',
  'seatViewIsometric',
  'seatViewFlat',
  'seatViewTabletop',
  'seatViewFollow',
  'undo',
  'redo',
] as const;

export type MenuActName = (typeof MENU_ACTS)[number];

/**
 * The entries that are not buttons at all and draw their own thing: the round and whose turn it is,
 * the master's borrowed eyes, the shelf of non-player pieces, the piece being moved, the reach
 * shapes, and the first-person view, entered by a player and shared by the master.
 */
export const MENU_CUSTOMS = [
  'turnIndicator',
  'persona',
  'npcBarShelf',
  'activeCharacter',
  'rangeShortcut',
  'firstPerson',
  'firstPersonShare',
] as const;

export type MenuCustomName = (typeof MENU_CUSTOMS)[number];

/**
 * The things done with one line said in chat, as the chat tools over the line offer them: each is
 * pressed on a line and does nothing apart from one, so a menu away from the chat never holds them.
 */
export const CHAT_TOOLS = [
  'reply',
  'quote',
  'react',
  'bookmark',
  'copyText',
  'shareAsMemo',
  'ticker',
  'targetNumber',
  'history',
  'original',
  'edit',
  'delete',
] as const;

export type ChatToolName = (typeof CHAT_TOOLS)[number];

/** What pressing an entry does. */
export type MenuAction =
  | { kind: 'panel'; panel: RoomPanelName }
  | { kind: 'toggle'; toggle: MenuToggleName }
  | { kind: 'cycle'; cycle: MenuCycleName }
  | { kind: 'act'; act: MenuActName }
  | { kind: 'custom'; custom: MenuCustomName }
  | { kind: 'chatTool'; tool: ChatToolName };

export interface MenuCommand {
  /** Tells the command apart from every other, and is what an arrangement writes down. */
  key: string;
  /** The mark it wears where nothing about the room changes it. */
  icon: string;
  /** The translation key of its name, likewise. */
  labelKey: string;
  action: MenuAction;
  audience: MenuAudience;
  /** The menus it may be put on. */
  surfaces: readonly BaseMenuSurface[];
  /** What the tests reach for it by, where it is older than the table and already had a name there. */
  testId?: string;
  /** Whether it is drawn faintly while it stands off, which only the switches over the table do. */
  dims?: boolean;
  /**
   * Whether pressing it leaves the small menu it sits in open: a switch of how this seat draws, or
   * of what floats over the table, which is pressed in turn to see each choice it moves through, or a
   * step back or forward through what was done, pressed as many times as there are steps.
   * Anything else that opens something or acts on the room closes the menu behind it.
   */
  stays?: boolean;
  /**
   * Whether pressing it takes a tool in hand, worked on the table until it is pressed again, rather
   * than switching what is shown (see `menuMarkOf`).
   */
  tool?: boolean;
}

/**
 * How a button shows what pressing it leaves standing, the same on every menu: `panel` for one that
 * opens a panel, marked under its mark while the panel stands; `switch` for one that turns something
 * on and off, which always says which it stands at; `tool` for one that takes a tool in hand, framed
 * and named in use while it is held; `none` for one that does something once, or moves on to its
 * next choice, which shows nothing it leaves.
 */
export type MenuMark = 'panel' | 'switch' | 'tool' | 'none';

/** How the button of a command shows what pressing it leaves standing (see `MenuMark`). */
export function menuMarkOf(command: MenuCommand): MenuMark {
  if (command.tool) return 'tool';
  if (command.action.kind === 'panel') return 'panel';
  return command.action.kind === 'toggle' ? 'switch' : 'none';
}

/** The menus away from the chat, which every command but the chat tools may be put on. */
const EVERYWHERE: readonly BaseMenuSurface[] = ['fab', 'gmToolbar', 'plToolbar'];
const TOOLBARS: readonly BaseMenuSurface[] = ['gmToolbar', 'plToolbar'];
const CHAT: readonly BaseMenuSurface[] = ['chatTools'];

type CommandOptions = {
  audience?: MenuAudience;
  surfaces?: readonly BaseMenuSurface[];
  testId?: string;
  dims?: boolean;
  stays?: boolean;
  tool?: boolean;
};

function make(
  key: string,
  icon: string,
  labelKey: string,
  action: MenuAction,
  { audience = 'anyone', surfaces = EVERYWHERE, testId, dims, stays, tool }: CommandOptions = {}
): MenuCommand {
  return {
    key,
    icon,
    labelKey,
    action,
    audience,
    surfaces,
    ...(testId ? { testId } : {}),
    ...(dims ? { dims } : {}),
    ...(stays ? { stays } : {}),
    ...(tool ? { tool } : {}),
  };
}

function panel(
  key: string,
  icon: string,
  name: RoomPanelName,
  labelKey: string,
  options: CommandOptions = {}
): MenuCommand {
  return make(key, icon, labelKey, { kind: 'panel', panel: name }, options);
}

function toggle(key: MenuToggleName, icon: string, labelKey: string, options: CommandOptions = {}): MenuCommand {
  return make(key, icon, labelKey, { kind: 'toggle', toggle: key }, options);
}

function cycle(key: MenuCycleName, icon: string, labelKey: string, options: CommandOptions = {}): MenuCommand {
  return make(key, icon, labelKey, { kind: 'cycle', cycle: key }, { stays: true, ...options });
}

/** A widget shown or hidden over the table, which a small menu stays open over to set the rest. */
function widget(key: MenuToggleName, icon: string, labelKey: string, options: CommandOptions = {}): MenuCommand {
  return toggle(key, icon, labelKey, { stays: true, ...options });
}

function act(key: MenuActName, icon: string, labelKey: string, options: CommandOptions = {}): MenuCommand {
  return make(key, icon, labelKey, { kind: 'act', act: key }, options);
}

function custom(key: MenuCustomName, icon: string, labelKey: string, options: CommandOptions): MenuCommand {
  return make(key, icon, labelKey, { kind: 'custom', custom: key }, options);
}
/** A thing done with one line said in chat, named `chat:` apart from the rest and put on the chat tools alone. */
function chatTool(tool: ChatToolName, icon: string, labelKey: string): MenuCommand {
  return make(`chat:${tool}`, icon, labelKey, { kind: 'chatTool', tool }, { surfaces: CHAT });
}

/**
 * Everything a menu can be told to do, each under one name.
 *
 * The table belongs to the program, not to whoever arranges the menus: an arrangement writes down
 * a `key` and nothing else, so no amount of editing what a screen has stored can conjure up a
 * command that is not here, or hand somebody one this table does not offer them.
 *
 * The names shown are borrowed from wherever each thing is already named, so arranging the menus
 * adds no second wording to keep in step with the first.
 */
export const MENU_COMMANDS: readonly MenuCommand[] = [
  panel('peerMenu', 'people', 'peerMenu', 'app.fab.peerMenu'),
  panel('chat', 'speaker_notes', 'chatWindow', 'app.fab.chat'),
  panel('roomSettings', 'room_preferences', 'roomSettings', 'app.fab.roomSettings'),
  panel('tableSetting', 'layers', 'tableSetting', 'app.fab.tableSetting'),
  panel('scene', 'theaters', 'boardScene', 'feature.scene.title', { audience: 'gameMaster' }),
  panel('mapEditor', 'architecture', 'mapEditor', 'feature.mapEditor.title', { audience: 'gameMaster' }),
  panel('dungeonGenerator', 'map', 'dungeonGenerator', 'feature.tabletop.dungeonGenerator.title', {
    audience: 'gameMaster',
  }),
  panel('tabletopDisplay', 'view_in_ar', 'tabletopDisplay', 'app.fab.seatView', { testId: 'seat-view' }),
  panel('inventory', 'folder_shared', 'inventory', 'app.fab.inventory'),
  panel('buffManager', 'timeline', 'buffManager', 'feature.buffManager.title', { audience: 'playing' }),
  panel('statusAilment', 'list_alt', 'statusAilment', 'feature.statusAilment.title'),
  panel('aiLink', 'smart_toy', 'aiLink', 'feature.aiLink.title', { testId: 'fab-ai-link' }),
  panel('aiGm', 'support_agent', 'aiGm', 'feature.aiGm.title', { audience: 'gameMaster', testId: 'fab-ai-gm' }),
  panel('diceTableSetting', 'casino', 'diceTableSetting', 'feature.dice.tableSetting.title'),
  panel('myDice', 'format_paint', 'myDice', 'feature.dice.myDice.title', { audience: 'playing' }),
  panel('dungeonRun', 'fort', 'dungeonRun', 'feature.dungeonRun.title', { audience: 'playing' }),
  panel('minigames', 'toll', 'minigames', 'feature.minigame.title'),
  panel('chohan', 'toll', 'chohan', 'feature.chohan.title'),
  panel('sicbo', 'toll', 'sicbo', 'feature.sicbo.title'),
  panel('images', 'photo_library', 'fileStorage', 'app.fab.images'),
  panel('models', 'view_in_ar', 'modelLibrary', 'app.fab.models'),
  panel('jukebox', 'queue_music', 'jukebox', 'app.fab.jukebox'),
  panel('cutIn', 'slideshow', 'cutInList', 'app.fab.cutIn'),
  panel('effectLibrary', 'auto_awesome', 'effectLibrary', 'feature.effect.title', { audience: 'playing' }),
  panel('battleCutIn', 'sports_martial_arts', 'battleCutIn', 'feature.battleCutIn.title'),
  panel('scenarioText', 'menu_book', 'scenarioText', 'feature.scenarioText.title', { audience: 'gameMaster' }),
  panel('skin', 'palette', 'skin', 'app.fab.skin', { testId: 'seat-skin' }),
  panel('soundSettings', 'volume_up', 'soundSettings', 'app.fab.soundSettings', { testId: 'seat-sound-settings' }),
  ...(AXE_EXPERIMENTAL_VOICE
    ? [panel('voiceCall', 'headset_mic', 'voiceCall', 'voice.title', { testId: 'fab-voice-call', audience: 'caller' })]
    : []),
  panel('objectList', 'category', 'objectList', 'app.fab.objectList', { audience: 'gameMaster' }),
  panel('partyList', 'group_work', 'partyList', 'feature.gmTools.party.title', { audience: 'gameMaster' }),
  panel('ownedCharacters', 'groups', 'ownedCharacters', 'app.fab.ownedCharacters', { audience: 'playing' }),
  panel('targetList', 'my_location', 'targetList', 'app.fab.targetList'),
  panel('characterRoster', 'recent_actors', 'characterRoster', 'app.fab.characterRoster'),
  panel('handOverview', 'back_hand', 'handOverview', 'app.fab.handOverview'),
  panel('characterGenerator', 'person_add_alt', 'characterGenerator', 'common.panel.characterGenerator', {
    audience: 'playing',
  }),
  panel('roomSnapshot', 'history', 'roomSnapshot', 'app.fab.roomSnapshot'),
  panel('shelf', 'shelves', 'shelf', 'feature.shelf.title', { audience: 'playing' }),
  panel('campaign', 'auto_stories', 'campaign', 'feature.campaign.title'),
  panel('documents', 'menu_book', 'documents', 'feature.documents.title'),
  panel('scenarioPack', 'library_add', 'scenarioPack', 'app.fab.scenarioPack', { audience: 'playing' }),
  panel('handout', 'mail_lock', 'handout', 'feature.handout.title'),
  panel('stagePlan', 'view_timeline', 'stagePlan', 'feature.stagePlan.title'),
  panel('extensions', 'extension', 'extensions', 'feature.extensions.title'),
  panel('schedule', 'event', 'schedule', 'feature.schedule.panel'),
  panel('safety', 'health_and_safety', 'safety', 'feature.safety.title'),
  panel('scenarioList', 'travel_explore', 'scenarioList', 'feature.scenarioShare.list.title'),
  panel('replay', 'movie_filter', 'replay', 'app.fab.replay'),
  panel('menuEditor', 'tune', 'menuEditor', 'feature.menuEditor.title'),
  panel('panelLayouts', 'view_quilt', 'panelLayouts', 'feature.panelLayout.title', { testId: 'fab-panel-layouts' }),
  panel('featureGuide', 'manage_search', 'featureGuide', 'feature.featureGuide.title', {
    testId: 'fab-feature-guide',
  }),
  panel('bugReport', 'bug_report', 'bugReport', 'feature.bugReport.title'),

  toggle('visualNovel', 'auto_stories', 'app.fab.visualNovel'),
  toggle('handRail', 'style', 'app.fab.hand', { audience: 'playing', testId: 'fab-entry-hand' }),
  toggle('darkness', 'bedtime', 'app.fab.darknessOn', { audience: 'gameMaster', dims: true }),
  toggle('fog', 'foggy', 'app.fab.fogOn', { audience: 'gameMaster', dims: true }),
  toggle('groundBrush', 'landscape', 'app.fab.groundBrush', {
    audience: 'gameMaster',
    testId: 'toolbar-ground-brush',
    dims: true,
    tool: true,
  }),
  toggle('ruler', 'straighten', 'app.fab.ruler', { audience: 'playing', testId: 'toolbar-ruler', tool: true }),
  toggle('nameLabels', 'label', 'app.fab.namesShown', { testId: 'toolbar-names', dims: true }),
  toggle('resourceBars', 'align_horizontal_left', 'app.fab.resourceBarsShown', {
    testId: 'toolbar-resource-bars',
    dims: true,
  }),
  toggle('buffs', 'auto_fix_high', 'app.fab.buffsShown', { testId: 'toolbar-buffs', dims: true }),
  toggle('speechBubbles', 'chat_bubble', 'app.fab.speechShown', { testId: 'toolbar-speech', dims: true }),
  toggle('pieceActions', 'touch_app', 'app.fab.pieceActionsShown', {
    audience: 'playing',
    testId: 'seat-piece-actions',
    dims: true,
  }),
  toggle('switchMarks', 'touch_app', 'app.fab.switchMarksShown', {
    audience: 'gameMaster',
    testId: 'seat-switch-marks',
    dims: true,
  }),
  toggle('faintConcealed', 'visibility', 'app.fab.faintConcealedShown', {
    audience: 'gameMaster',
    testId: 'seat-faint-concealed',
    dims: true,
  }),
  toggle('toolbarFollowsTurn', 'swap_horiz', 'app.fab.sceneFollowsOn', {
    audience: 'playing',
    testId: 'seat-toolbar-follows',
    dims: true,
  }),
  toggle('viewGather', 'filter_center_focus', 'feature.turnFocus.gatherOn', {
    testId: 'seat-view-gather',
    stays: true,
  }),
  toggle('npcBar', 'groups', 'app.fab.npcBar', { audience: 'gameMaster' }),
  toggle('topDownNorthUp', 'north', 'feature.tabletop.seatView.look_northUp', { dims: true }),
  toggle('topDownBare', 'layers_clear', 'feature.tabletop.seatView.look_bare', { dims: true }),
  toggle('topDownLabelsBelow', 'vertical_align_bottom', 'feature.tabletop.seatView.look_labelsBelow', {
    dims: true,
  }),
  toggle('denseLayout', 'density_medium', 'app.fab.denseOff', { testId: 'seat-dense-layout', stays: true }),
  toggle('docking', 'view_sidebar', 'app.fab.dockingOn', { testId: 'seat-docking', stays: true }),
  widget('widgetPlToolbar', 'person', 'app.fab.plTools', { audience: 'player', testId: 'seat-widget-plToolbar' }),
  widget('widgetGmToolbar', 'shield', 'app.fab.gmTools', {
    audience: 'gameMaster',
    testId: 'seat-widget-gmToolbar',
  }),
  widget('widgetClock', 'schedule', 'app.fab.clock', { testId: 'seat-widget-clock' }),
  widget('widgetGameClock', 'wb_twilight', 'app.fab.gameClock', { testId: 'seat-widget-gameClock' }),
  widget('widgetCompass', 'explore', 'app.fab.compass', { testId: 'seat-widget-compass' }),
  widget('widgetRecording', 'radio_button_checked', 'app.fab.recording', {
    testId: 'seat-widget-recording',
  }),
  widget('widgetConnectionQuality', 'network_check', 'app.fab.connectionQuality', {
    testId: 'seat-widget-connectionQuality',
  }),
  widget('widgetMiniPlayer', 'play_circle', 'app.fab.miniPlayer', { testId: 'seat-widget-miniPlayer' }),
  widget('widgetHotbar', 'apps', 'feature.hotbar.toggle', { audience: 'playing', testId: 'seat-widget-hotbar' }),
  widget('widgetPlaceDock', 'add_circle', 'feature.placeDock.toggle', {
    audience: 'maker',
    testId: 'seat-widget-placeDock',
  }),
  widget('widgetSeatView', 'view_in_ar', 'app.fab.seatViewWidget', { testId: 'seat-widget-seatView' }),
  widget('widgetProgressClocks', 'data_usage', 'app.fab.progressClocks', { testId: 'seat-widget-progressClocks' }),
  widget('widgetTurnBar', 'hourglass_top', 'app.fab.turnBar', { testId: 'seat-widget-turnBar' }),

  cycle('theme', 'brightness_auto', 'common.theme.auto', { testId: 'seat-theme' }),
  cycle('wordSize', 'format_size', 'common.wordSize.standard', { testId: 'seat-word-size' }),
  cycle('motion', 'motion_photos_auto', 'common.motion.auto', { testId: 'seat-motion' }),
  cycle('turnFocus', 'center_focus_strong', 'feature.turnFocus.all', { testId: 'seat-turn-focus' }),
  cycle('renderLite', 'blur_circular', 'common.renderLite.auto', { testId: 'seat-render-lite' }),
  cycle('tableQuality', 'hdr_auto', 'common.tableQuality.auto', { testId: 'seat-table-quality' }),
  cycle('language', 'translate', 'common.language.switchTooltip', { testId: 'seat-lang' }),
  cycle('buffView', 'auto_fix_high', 'feature.plTools.buffView', {
    audience: 'playing',
    testId: 'buff-view-cycle',
  }),
  cycle('buffIconSize', 'photo_size_select_large', 'feature.plTools.buffIconSize', {
    audience: 'playing',
    testId: 'buff-icon-size-cycle',
  }),

  act('save', 'save', 'app.fab.save', { testId: 'save-load-save' }),
  act('zipLoad', 'open_in_browser', 'app.fab.zipLoad', { audience: 'playing', testId: 'save-load-load' }),
  act('importCharacter', 'person_add', 'app.fab.importCharacter', {
    audience: 'playing',
    testId: 'save-load-import-character',
  }),
  act('startRoomKeep', 'home', 'app.fab.startRoomKeep', { testId: 'save-load-start-room-keep' }),
  act('startRoomForget', 'settings_backup_restore', 'app.fab.startRoomForget', {
    testId: 'save-load-start-room-forget',
  }),
  act('installApp', 'add_to_home_screen', 'app.fab.installApp', { testId: 'seat-install-app' }),
  act('useMobileLayout', 'smartphone', 'feature.mobile.useMobile', { testId: 'seat-use-mobile' }),
  act('seatViewPerspective', 'view_in_ar', 'app.fab.seatViewPerspective', { stays: true }),
  act('seatViewIsometric', 'layers', 'app.fab.seatViewIsometric', { stays: true }),
  act('seatViewFlat', 'grid_view', 'app.fab.seatViewFlat', { stays: true }),
  act('seatViewTabletop', 'tablet', 'app.fab.seatViewTabletop', { stays: true }),
  act('seatViewFollow', 'hdr_auto', 'app.fab.seatViewFollow', { stays: true }),
  act('turnNext', 'chevron_right', 'feature.turnOrder.next', { audience: 'gameMaster' }),
  act('turnPrev', 'chevron_left', 'feature.turnOrder.prev', { audience: 'gameMaster' }),
  act('releaseOwnership', 'key_off', 'app.fab.releaseOwnership', { audience: 'gameMaster' }),
  act('buttonGuide', 'help_outline', 'app.fab.buttonGuide'),
  act('firstPersonView', 'visibility', 'app.fab.firstPersonEnter', {
    audience: 'playing',
    surfaces: ['fab'],
    tool: true,
  }),
  act('undo', 'undo', 'feature.history.undo', { audience: 'playing', testId: 'table-undo', stays: true }),
  act('redo', 'redo', 'feature.history.redo', { audience: 'playing', testId: 'table-redo', stays: true }),

  custom('turnIndicator', 'hourglass_top', 'feature.turnOrder.title', { surfaces: TOOLBARS }),
  custom('persona', 'visibility', 'feature.gmTools.persona.title', {
    audience: 'gameMaster',
    surfaces: ['gmToolbar'],
  }),
  custom('npcBarShelf', 'groups', 'app.fab.npcBar', { audience: 'gameMaster', surfaces: ['gmToolbar'] }),
  custom('activeCharacter', 'account_circle', 'feature.plTools.active.title', {
    audience: 'player',
    surfaces: ['plToolbar'],
  }),
  custom('rangeShortcut', 'radar', 'feature.plTools.range.title', { audience: 'player', surfaces: ['plToolbar'] }),
  custom('firstPerson', 'visibility', 'feature.firstPerson.enter', {
    audience: 'player',
    surfaces: ['plToolbar'],
    testId: 'first-person-enter',
    tool: true,
  }),
  custom('firstPersonShare', 'visibility', 'feature.firstPerson.shareMenu', {
    audience: 'gameMaster',
    surfaces: ['gmToolbar'],
    testId: 'first-person-share',
  }),
  chatTool('reply', 'reply', 'feature.chat.message.reply'),
  chatTool('quote', 'format_quote', 'feature.chat.message.quote'),
  chatTool('react', 'add_reaction', 'feature.chat.message.react'),
  chatTool('bookmark', 'bookmark_add', 'feature.chat.message.bookmarks.button'),
  chatTool('copyText', 'content_copy', 'feature.chat.message.copyText'),
  chatTool('shareAsMemo', 'note_add', 'feature.chat.message.shareAsMemo'),
  chatTool('ticker', 'campaign', 'feature.chat.message.ticker'),
  chatTool('targetNumber', 'push_pin', 'feature.chat.message.pinTargetNumber'),
  chatTool('history', 'history', 'feature.chat.message.history.title'),
  chatTool('original', 'subdirectory_arrow_left', 'feature.chat.message.jumpToOriginal'),
  chatTool('edit', 'edit', 'feature.chat.message.edit'),
  chatTool('delete', 'delete_outline', 'feature.chat.message.deleteLine'),
];

/** The chat tool a command stands for, or null for a command that is not one. */
export function chatToolOf(command: MenuCommand): ChatToolName | null {
  return command.action.kind === 'chatTool' ? command.action.tool : null;
}

const BY_KEY: ReadonlyMap<string, MenuCommand> = new Map(MENU_COMMANDS.map((command) => [command.key, command]));

/** The commands this version has in the experimental build alone. */
const EXPERIMENTAL_COMMANDS: ReadonlySet<string> = new Set(['voiceCall']);

/**
 * Whether a command is one this version has, but not in the build at hand: the arrangements that come with the
 * app hold it in every build, and one without it neither draws it nor says it is missing.
 */
export function isLeftOutOfBuild(key: string, experimental: boolean = AXE_EXPERIMENTAL_VOICE): boolean {
  return !experimental && EXPERIMENTAL_COMMANDS.has(key);
}

/**
 * The commands that go by another name now, by the name an arrangement or a hotbar kept from before may
 * hold them under.
 */
const RENAMED: ReadonlyMap<string, string> = new Map([['viewMode', 'tabletopDisplay']]);

/** The command that goes by this name, or went by it once, or null where no such command exists in this version. */
export function menuCommandOf(key: string): MenuCommand | null {
  return BY_KEY.get(RENAMED.get(key) ?? key) ?? null;
}

const BY_PANEL: ReadonlyMap<string, MenuCommand> = new Map(
  MENU_COMMANDS.flatMap((command) =>
    command.action.kind === 'panel' ? [[command.action.panel, command] as const] : []
  )
);

/**
 * The command that opens the room panel by this name, or null for a panel no command opens: its mark
 * and its name are the panel's own, as a docked panel's head draws them.
 */
export function panelCommandOf(name: string): MenuCommand | null {
  return BY_PANEL.get(name) ?? null;
}

/** Whether a seat is offered this command at all. What it is not offered never draws and never runs. */
export function isMenuCommandOffered(command: MenuCommand, seat: MenuSeat): boolean {
  return isAudienceOffered(command.audience, seat);
}

/** Whether a seat is among those an audience names. */
export function isAudienceOffered(audience: MenuAudience, seat: MenuSeat): boolean {
  const role = seat.role;
  switch (audience) {
    case 'anyone':
      return true;
    case 'playing':
      return role !== PeerRole.Guest;
    case 'player':
      return role === PeerRole.Player;
    case 'gameMaster':
      return role === PeerRole.GameMaster;
    case 'boardEditor':
      return seat.editsBoard;
    case 'maker':
      return seat.makes;
    case 'caller':
      return seat.calls;
  }
}

/** Whether a command may be put on this menu. A lineup for a scene takes what its toolbar takes. */
export function menuCommandFits(command: MenuCommand, surface: MenuSurface): boolean {
  return command.surfaces.includes(baseMenuSurfaceOf(surface));
}

/** The commands a seat may put on a menu, in the order the table lists them. */
export function menuCommandsFor(surface: MenuSurface, seat: MenuSeat): MenuCommand[] {
  return MENU_COMMANDS.filter((command) => menuCommandFits(command, surface) && isMenuCommandOffered(command, seat));
}

/**
 * What a menu entry's label names, without the state or the aside it goes on to say: `Darkness` out
 * of `Darkness: off (click to turn on)`, `Object list` out of `Object list (GM)`. A bar that writes
 * names beside its buttons writes this, and leaves the rest to the button's own look and to the
 * whole label in its tooltip.
 */
export function menuLabelHead(label: string): string {
  const head = label.split(/[:：(（]/)[0].trim();
  return head.length > 0 ? head : label;
}

/**
 * A menu entry's label without the aside a state ends on: `Darkness: on` out of
 * `Darkness: on (click to turn off)`. A tile that is pressed rather than pointed at writes this, the
 * aside being about the pointer. A label that names no state keeps what it has in brackets, which
 * is then part of the name: `Buff display (whole)`.
 */
export function menuLabelWithoutAside(label: string): string {
  const stated = /^(.*[:：].*?)\s*[(（][^()（）]*[)）]\s*$/.exec(label);
  return stated ? stated[1].trim() : label;
}

/**
 * The commands for things the small-screen layout does not draw: the widgets that stand over the
 * table of a wide screen, the toolbars, the shelf in the master's toolbar, and the settings of
 * those, the dense layout and the docking of a wide screen among them. There they would switch something that is
 * not there, so the menus do not offer them.
 */
export const SMALL_SCREEN_ABSENT: ReadonlySet<string> = new Set([
  'widgetPlToolbar',
  'widgetGmToolbar',
  'widgetClock',
  'widgetGameClock',
  'widgetCompass',
  'widgetConnectionQuality',
  'widgetMiniPlayer',
  'widgetPlaceDock',
  'widgetSeatView',
  'npcBar',
  'toolbarFollowsTurn',
  'panelLayouts',
  'denseLayout',
  'docking',
]);
