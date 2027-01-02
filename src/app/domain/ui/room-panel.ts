/** The panels that belong to one character, which cannot be opened without saying whose. */
export const CHARACTER_PANELS = ['chatPalette', 'sheet', 'remoteController'] as const;

/** The panels that belong to the room itself, which anyone can open at any time. */
export const ROOM_PANELS = [
  'chatWindow',
  'peerMenu',
  'tableSetting',
  'roomSettings',
  'inventory',
  'objectList',
  'fileStorage',
  'modelLibrary',
  'jukebox',
  'cutInList',
  'characterGenerator',
  'characterImport',
  'ownedCharacters',
  'targetList',
  'characterRoster',
  'handOverview',
  'partyList',
  'buffManager',
  'statusAilment',
  'diceTableSetting',
  'myDice',
  'minigames',
  'chohan',
  'sicbo',
  'effectLibrary',
  'battleCutIn',
  'boardScene',
  'scenarioText',
  'mapEditor',
  'tableShelf',
  'dungeonGenerator',
  'dungeonRun',
  'roomSnapshot',
  'scenarioPack',
  'scenarioList',
  'handout',
  'stagePlan',
  'schedule',
  'safety',
  'shelf',
  'campaign',
  'documents',
  'replay',
  'tabletopDisplay',
  'skin',
  'soundSettings',
  'voiceCall',
  'menuEditor',
  'panelLayouts',
  'featureGuide',
  'bugReport',
  'aiLink',
  'aiGm',
] as const;

export type CharacterPanelName = (typeof CHARACTER_PANELS)[number];
export type RoomPanelName = (typeof ROOM_PANELS)[number];
export type PanelName = CharacterPanelName | RoomPanelName;

/**
 * The names that ask for one part of another of the room's panels, each with that panel and the part
 * meant: a name a panel went by before another took it in, which a menu or an arrangement kept from
 * before still asks by, as the game master's half of the AI link panel and chō-han among the minigames;
 * or one game among the minigames, which a menu entry of its own opens the panel on, as sic bo.
 */
const ROOM_PANEL_PARTS = {
  aiGm: { panel: 'aiLink', part: 'gm' },
  chohan: { panel: 'minigames', part: 'chohan' },
  sicbo: { panel: 'minigames', part: 'sicbo' },
} as const satisfies Partial<Record<RoomPanelName, { panel: RoomPanelName; part: string }>>;

type PartRoomPanelName = keyof typeof ROOM_PANEL_PARTS;
/** A panel of the room by the name it goes by now. */
export type StandingRoomPanelName = Exclude<RoomPanelName, PartRoomPanelName>;
/** A part of one of the room's panels, as a name asks for it. */
export type RoomPanelPart = (typeof ROOM_PANEL_PARTS)[PartRoomPanelName];
/** The panel a name asks for, and the part of it where the name means one. */
export type AskedRoomPanel = RoomPanelPart | { readonly panel: StandingRoomPanelName; readonly part?: undefined };

/**
 * Whether a name is that of one of the room's panels as it goes by now: one this browser remembers
 * where it was left and where it was docked, as anything opened by its name alone.
 */
export function isStandingRoomPanel(name: string): name is StandingRoomPanelName {
  return (ROOM_PANELS as readonly string[]).includes(name) && !(name in ROOM_PANEL_PARTS) && isRoomPanelBuilt(name);
}

/**
 * Whether this build carries a panel of the room: every one does but the voice call's, which only
 * the experimental build does (see `AXE_EXPERIMENTAL_VOICE`). A name of a panel the build leaves out
 * reads as no panel's, so a place or an arrangement an experimental build kept is let go.
 */
export function isRoomPanelBuilt(name: string): boolean {
  return AXE_EXPERIMENTAL_VOICE || name !== 'voiceCall';
}

/**
 * The panel a name of the room's panels asks for, and the part of it where the name means one.
 * Everything that takes a panel's name reads it through here, so a name means the same wherever it is
 * asked by.
 */
export function roomPanelNamed(name: RoomPanelName): AskedRoomPanel {
  return name in ROOM_PANEL_PARTS
    ? ROOM_PANEL_PARTS[name as PartRoomPanelName]
    : { panel: name as StandingRoomPanelName };
}

/**
 * The panel a name this browser kept stands for now, as where a panel was left, where it was docked, or
 * the panels of an arrangement: a name a panel goes by now as that panel, one that asks for a part of a
 * panel as the panel, and null for anything else. Everything that reads a name kept reads it through
 * here, so a panel kept by the name it went by before another took it in comes back as that one.
 */
export function keptRoomPanelName(name: string): StandingRoomPanelName | null {
  if (isStandingRoomPanel(name)) return name;
  return Object.hasOwn(ROOM_PANEL_PARTS, name) ? ROOM_PANEL_PARTS[name as PartRoomPanelName].panel : null;
}

export const DEFAULT_CHARACTER_PANEL: CharacterPanelName = 'chatPalette';

export const STATUS_AILMENT_PANEL = 'status-ailment';

const LABEL_KEYS: Record<CharacterPanelName | StandingRoomPanelName, string> = {
  chatPalette: 'feature.hotbar.panelName.chatPalette',
  sheet: 'feature.hotbar.panelName.sheet',
  remoteController: 'feature.hotbar.panelName.remoteController',
  chatWindow: 'common.panel.chatWindow',
  peerMenu: 'common.panel.peerMenu',
  tableSetting: 'common.panel.gameTableSetting',
  roomSettings: 'common.panel.roomSettings',
  inventory: 'common.panel.inventory',
  objectList: 'common.panel.objectList',
  fileStorage: 'common.panel.fileStorage',
  modelLibrary: 'feature.media.modelLibrary.title',
  jukebox: 'common.panel.jukebox',
  cutInList: 'common.panel.cutInList',
  characterGenerator: 'common.panel.characterGenerator',
  characterImport: 'common.panel.characterImport',
  ownedCharacters: 'common.panel.ownedCharacters',
  targetList: 'common.panel.targetList',
  characterRoster: 'common.panel.characterRoster',
  handOverview: 'common.panel.handOverview',
  partyList: 'feature.gmTools.party.title',
  buffManager: 'feature.buffManager.title',
  statusAilment: 'feature.statusAilment.title',
  diceTableSetting: 'feature.dice.tableSetting.title',
  myDice: 'feature.dice.myDice.title',
  minigames: 'feature.minigame.title',
  effectLibrary: 'feature.effect.panelTitle',
  battleCutIn: 'feature.battleCutIn.title',
  boardScene: 'feature.scene.title',
  scenarioText: 'feature.scenarioText.title',
  mapEditor: 'feature.mapEditor.title',
  tableShelf: 'feature.mapEditor.tableShelf.title',
  dungeonGenerator: 'feature.tabletop.dungeonGenerator.title',
  dungeonRun: 'feature.dungeonRun.title',
  roomSnapshot: 'common.panel.roomSnapshot',
  scenarioPack: 'common.panel.scenarioPack',
  scenarioList: 'feature.scenarioShare.list.title',
  handout: 'feature.handout.title',
  stagePlan: 'feature.stagePlan.title',
  schedule: 'feature.schedule.panel',
  safety: 'feature.safety.title',
  campaign: 'feature.campaign.title',
  shelf: 'feature.shelf.title',
  documents: 'feature.documents.title',
  replay: 'common.panel.replay',
  tabletopDisplay: 'feature.tabletop.seatView.title',
  skin: 'feature.skin.title',
  soundSettings: 'common.panel.soundSettings',
  voiceCall: 'voice.title',
  menuEditor: 'feature.menuEditor.title',
  panelLayouts: 'feature.panelLayout.title',
  featureGuide: 'feature.featureGuide.title',
  bugReport: 'feature.bugReport.title',
  aiLink: 'feature.aiLink.title',
};

/** Anything unknown reads as the chat palette, which is where a panel slot starts. */
export function toCharacterPanelName(value: unknown): CharacterPanelName {
  const held = typeof value === 'string' ? value : '';
  return (CHARACTER_PANELS as readonly string[]).includes(held)
    ? (held as CharacterPanelName)
    : DEFAULT_CHARACTER_PANEL;
}

/** What the panel is called on screen, borrowed from wherever it is already named. */
export function panelLabelKey(panel: PanelName): string {
  const character = (CHARACTER_PANELS as readonly string[]).includes(panel);
  return LABEL_KEYS[character ? (panel as CharacterPanelName) : roomPanelNamed(panel as RoomPanelName).panel];
}
