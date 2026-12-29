import { InjectionToken, Type } from '@angular/core';

/**
 * What starts by the app's screen being built, in the order it starts in: every feature's event handler
 * and the services of the application that stay up as long as the app does. Each subscribes from its own
 * constructor under `@Injectable({ providedIn: 'root' })`, so nothing holds on to one: to be injected is
 * to be started. What listens for the same thing hears of it in this order.
 */
export const START_ORDER = [
  'alarm',
  'buttonGuide',
  'featureGuide',
  'surfaceSpotlight',
  'toolbarScene',
  'panelDockMemory',
  'placeSheet',
  'tabletopShortcut',
  'diceChat',
  'diceThrow',
  'sealedDice',
  'diceThrowService',
  'chatSettings',
  'chatSound',
  'chatTabReaders',
  'awayNotice',
  'awayDigest',
  'pushNotice',
  'turnSound',
  'turnFocus',
  'viewGather',
  'targetRelease',
  'switchApproach',
  'switchHeard',
  'castPlace',
  'dungeonRun',
  'switchTimer',
  'seatView',
  'effectChat',
  'pictureEffectChat',
  'statusAilmentEffect',
  'resetUndo',
  'battleCutIn',
  'battleChat',
  'defeatMove',
  'vote',
  'chohan',
  'sicbo',
  'card',
  'visualNovel',
  'cutIn',
  'mix',
  'network',
  'expel',
  'peerHeartbeat',
  'roomArchive',
  'replay',
  'imageDrop',
  'modelDrop',
  'modelMotion',
  'filesTooLarge',
  'filesLoading',
  'assetRemoval',
  'movePlan',
  'ccfoliaRoomImport',
  'stampPackDrop',
  'scenarioPack',
  'mapImport',
  'documents',
  'shelf',
  'campaign',
  'fogMemory',
  'sceneAsk',
  'safetyLines',
  'handheld',
  'handout',
  'cutInService',
  'audioAnalysisService',
  'speechBubbleService',
  'chatFontService',
  'gravityService',
  'legacyScratchMaskMigrationService',
  'skinService',
] as const;

export type StartedName = (typeof START_ORDER)[number];

/** Some of what starts with the screen, by its name in {@link START_ORDER}. */
export type StartedWithScreen = Partial<Record<StartedName, Type<unknown>>>;

/**
 * What starts with the screen, in the parts it is handed over in: that of the first file
 * (`started-in-main.ts`) and that of the file beside it (`beside-main.ts`). There is no default, so an app
 * put together without them fails rather than starts deaf.
 */
export const STARTED_WITH_SCREEN = new InjectionToken<readonly StartedWithScreen[]>('what starts with the screen');

/** What starts with the screen out of the parts it was handed over in, in the order it starts in. */
export function inStartOrder(parts: readonly StartedWithScreen[]): Type<unknown>[] {
  const all: StartedWithScreen = Object.assign({}, ...parts);
  return START_ORDER.map((name) => {
    const started = all[name];
    if (!started) throw new Error(`nothing starts as ${name}`);
    return started;
  });
}
