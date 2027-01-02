/** The name of the database the room's automatic saves are kept in. */
export const ROOM_SNAPSHOT_DATABASE = 'axe-room-snapshots';

/** The name of the database recorded replays are kept in. */
export const REPLAY_LOG_DATABASE = 'axe-replay-logs';

/** The name of the database the voices of a recording's call are kept in, apart from the recording. */
export const REPLAY_VOICE_DATABASE = 'axe-replay-voices';

/** The name of the database the skin pictures are kept in. */
export const SKIN_IMAGE_DATABASE = 'axe-skin-images';

/** The name of the database the dice pictures are kept in. */
export const DICE_IMAGE_DATABASE = 'axe-dice-images';

/** The name of the database the room this browser starts on is kept in. */
export const START_ROOM_DATABASE = 'axe-start-room';

/** The name of the database this browser's own shelf of pieces, sheets and rooms is kept in. */
export const SHELF_DATABASE = 'axe-shelf';

/** The name of the database the PDF documents this browser opens are kept in. */
export const DOCUMENT_DATABASE = 'axe-documents';

/** The name of the database this browser's own books of campaigns are kept in. */
export const CAMPAIGN_DATABASE = 'axe-campaigns';

/** The name of the database the rooms those books were closed on are kept in, apart from what is written in them. */
export const CAMPAIGN_ROOM_DATABASE = 'axe-campaign-rooms';

/** The name of the database what this browser was handed of roles, or keeps of them as their game master, is kept in. */
export const HANDOUT_DATABASE = 'axe-handouts';

/** The name of the database the maps still being made in the map editor are kept in. */
export const MAP_DRAFT_DATABASE = 'axe-map-drafts';

/** Every database the app keeps in this browser. */
export const APP_DATABASES = [
  ROOM_SNAPSHOT_DATABASE,
  REPLAY_LOG_DATABASE,
  REPLAY_VOICE_DATABASE,
  SKIN_IMAGE_DATABASE,
  DICE_IMAGE_DATABASE,
  START_ROOM_DATABASE,
  SHELF_DATABASE,
  DOCUMENT_DATABASE,
  CAMPAIGN_DATABASE,
  CAMPAIGN_ROOM_DATABASE,
  HANDOUT_DATABASE,
  MAP_DRAFT_DATABASE,
];
