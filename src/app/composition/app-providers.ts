import {
  EnvironmentProviders,
  ErrorHandler,
  inject,
  provideAppInitializer,
  Provider,
  provideZonelessChangeDetection,
} from '@angular/core';
import { StartRoomService } from '@axe/application/file/start-room.service';
import { LanguageService } from '@axe/application/i18n/language.service';
import { transLocoConfig } from '@axe/application/i18n/transloco.config';
import { TranslocoHttpLoader } from '@axe/application/i18n/transloco-http-loader';
import { FaultKeepingErrorHandler } from '@axe/application/logging/fault-keeping-error-handler';
import { PanelService } from '@axe/application/ui/panel.service';
import { AppInitializationService } from '@axe/composition/app-initialization.service';
import { BEFORE_BOARD_MODE_PROVIDER } from '@axe/composition/before-board-mode.provider';
import { BEFORE_RELOAD_PROVIDER } from '@axe/composition/before-reload.provider';
import { BOARD_SWITCH_MENU_PROVIDER } from '@axe/composition/board-switch-menu.provider';
import { CLASS_SINGLETON_PROVIDERS } from '@axe/composition/class-provider';
import { OVERLAY_PROVIDERS } from '@axe/composition/overlay-providers';
import { SELECTION_MENU_GROUPS_PROVIDER } from '@axe/composition/selection-menu-groups.provider';
import { SHELF_HANDS_PROVIDER } from '@axe/composition/shelf-hands.provider';
import { STARTED_IN_MAIN } from '@axe/composition/started-in-main';
import { STARTED_WITH_SCREEN } from '@axe/composition/started-with-screen';
import { provideTransloco } from '@jsverse/transloco';

/**
 * Everything the app is started with, but what runs before its first screen and what comes in the file
 * beside this one (`beside-main.ts`).
 *
 * PanelService is named here because every panel provides one of its own as well; the app's own is
 * the one a service outside any panel is given.
 */
export const APP_PROVIDERS: (Provider | EnvironmentProviders)[] = [
  provideZonelessChangeDetection(),
  { provide: ErrorHandler, useClass: FaultKeepingErrorHandler },
  provideTransloco({ config: transLocoConfig, loader: TranslocoHttpLoader }),
  ...CLASS_SINGLETON_PROVIDERS,
  ...OVERLAY_PROVIDERS,
  BEFORE_BOARD_MODE_PROVIDER,
  BEFORE_RELOAD_PROVIDER,
  BOARD_SWITCH_MENU_PROVIDER,
  SELECTION_MENU_GROUPS_PROVIDER,
  SHELF_HANDS_PROVIDER,
  { provide: STARTED_WITH_SCREEN, useValue: STARTED_IN_MAIN, multi: true },
  PanelService,
];

/** What runs before the first screen is drawn, in this order: the language, the room's own objects, the start room. */
export const APP_INITIALIZERS: EnvironmentProviders[] = [
  provideAppInitializer(() => inject(LanguageService).initialize()),
  provideAppInitializer(() => inject(AppInitializationService).initialize()),
  provideAppInitializer(() => inject(StartRoomService).prepare()),
];
