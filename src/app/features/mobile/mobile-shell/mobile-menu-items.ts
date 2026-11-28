import { MenuAudience } from '@axe/domain/ui/menu-command';

export type MobileMenuAction =
  | 'featureGuide'
  | 'peerMenu'
  | 'tableSetting'
  | 'roomSettings'
  | 'images'
  | 'models'
  | 'jukebox'
  | 'soundSettings'
  | 'cutIn'
  | 'effect'
  | 'inventory'
  | 'targetList'
  | 'objectList'
  | 'party'
  | 'mapEditor'
  | 'dungeonGenerator'
  | 'place'
  | 'createObject'
  | 'importCharacter'
  | 'roomSnapshot'
  | 'replay'
  | 'visualNovel'
  | 'hand'
  | 'darkness'
  | 'turnPrev'
  | 'turnNext'
  | 'activePalette'
  | 'zipLoad'
  | 'save';

export interface MobileMenuItem {
  readonly action: MobileMenuAction;
  readonly icon: string;
  readonly labelKey: string;
  readonly gameMasterOnly?: boolean;
  /** Who is offered it among the seats that see the section it is in; anyone when unset. */
  readonly audience?: MenuAudience;
}

export const MOBILE_MENU_ITEMS: readonly MobileMenuItem[] = [
  { action: 'featureGuide', icon: 'manage_search', labelKey: 'feature.featureGuide.title' },
  { action: 'peerMenu', icon: 'people', labelKey: 'app.fab.peerMenu' },
  { action: 'tableSetting', icon: 'layers', labelKey: 'app.fab.tableSetting' },
  { action: 'roomSettings', icon: 'tune', labelKey: 'app.fab.roomSettings', gameMasterOnly: true },
  { action: 'images', icon: 'photo_library', labelKey: 'app.fab.images' },
  { action: 'models', icon: 'view_in_ar', labelKey: 'app.fab.models' },
  { action: 'jukebox', icon: 'queue_music', labelKey: 'app.fab.jukebox' },
  { action: 'soundSettings', icon: 'volume_up', labelKey: 'app.fab.soundSettings' },
  { action: 'cutIn', icon: 'slideshow', labelKey: 'app.fab.cutIn' },
  { action: 'effect', icon: 'auto_awesome', labelKey: 'feature.effect.title', audience: 'playing' },
  { action: 'inventory', icon: 'folder_shared', labelKey: 'app.fab.inventory' },
  { action: 'targetList', icon: 'my_location', labelKey: 'app.fab.targetList' },
  { action: 'objectList', icon: 'list_alt', labelKey: 'feature.mobile.objectList', gameMasterOnly: true },
  { action: 'party', icon: 'diversity_3', labelKey: 'feature.gmTools.party.title', gameMasterOnly: true },
  { action: 'darkness', icon: 'dark_mode', labelKey: 'feature.mobile.darkness', gameMasterOnly: true },
  { action: 'turnPrev', icon: 'skip_previous', labelKey: 'feature.mobile.turnPrev', gameMasterOnly: true },
  { action: 'turnNext', icon: 'skip_next', labelKey: 'feature.mobile.turnNext', gameMasterOnly: true },
  { action: 'mapEditor', icon: 'edit_square', labelKey: 'feature.mapEditor.title', gameMasterOnly: true },
  {
    action: 'dungeonGenerator',
    icon: 'map',
    labelKey: 'feature.tabletop.dungeonGenerator.title',
    gameMasterOnly: true,
  },
  { action: 'place', icon: 'add_circle', labelKey: 'feature.placeDock.title', audience: 'playing' },
  { action: 'createObject', icon: 'person_add_alt', labelKey: 'app.fab.createObject', audience: 'playing' },
  { action: 'importCharacter', icon: 'person_add', labelKey: 'app.fab.importCharacter', audience: 'playing' },
  { action: 'roomSnapshot', icon: 'history', labelKey: 'app.fab.roomSnapshot' },
  { action: 'replay', icon: 'receipt_long', labelKey: 'app.fab.replay' },
  { action: 'visualNovel', icon: 'auto_stories', labelKey: 'app.fab.visualNovel' },
  { action: 'activePalette', icon: 'chat', labelKey: 'feature.mobile.activePalette', audience: 'playing' },
  { action: 'hand', icon: 'style', labelKey: 'app.fab.handCards', audience: 'playing' },
  { action: 'zipLoad', icon: 'open_in_browser', labelKey: 'app.fab.zipLoad', audience: 'playing' },
  { action: 'save', icon: 'sd_storage', labelKey: 'app.fab.save' },
];

/** The mobile menu entries everyone gets, in menu order. */
export function sharedMobileMenuItems(): MobileMenuItem[] {
  return MOBILE_MENU_ITEMS.filter((item) => !item.gameMasterOnly);
}

/** The mobile menu entries shown to the game master alone, in menu order. */
export function gameMasterMobileMenuItems(): MobileMenuItem[] {
  return MOBILE_MENU_ITEMS.filter((item) => item.gameMasterOnly === true);
}
