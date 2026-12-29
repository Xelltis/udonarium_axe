import { inject, Injector, Provider } from '@angular/core';
import {
  CHAT_PORTRAIT_LOADER,
  CONFIRM_DIALOG_LOADER,
  CONTEXT_MENU_LOADER,
  FAULT_REPORT_OPENER,
  FOUR_WAY_RADIAL_MENU_LOADER,
  LOAD_FAILURE_NOTICE,
} from '@axe/application/ui/overlay-components';
import { PANEL_DOCK_DRIVER_LOADER } from '@axe/application/ui/panel-dock-driver';
import { ReloadNoticeService } from '@axe/application/ui/reload-notice.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { TOOLTIP_PANEL_LOADER } from '@axe/ui/directives/tooltip.directive';

/**
 * The components the panel, dialogue, menu and tooltip services put on screen, handed in from here
 * because the layers those services live in may not import them. The frames themselves come in a file
 * beside the first (see `beside-main.ts`).
 *
 * What is seldom wanted is fetched the first time it is asked for, and a fetch that fails after a
 * release asks the reader to reload. The reload notice is looked up only when a fetch fails: what it
 * runs before a reload reaches back to the start room, which uses these loaders too, so taking the
 * notice up front would make each wait for the other.
 */
export const OVERLAY_PROVIDERS: Provider[] = [
  {
    provide: CONFIRM_DIALOG_LOADER,
    useValue: () =>
      import('@axe/ui/components/confirm-dialog/confirm-dialog.component').then((m) => m.ConfirmDialogComponent),
  },
  {
    provide: FOUR_WAY_RADIAL_MENU_LOADER,
    useValue: () =>
      import('@axe/ui/components/four-way-radial-menu/four-way-radial-menu.component').then(
        (m) => m.FourWayRadialMenuComponent
      ),
  },

  {
    provide: FAULT_REPORT_OPENER,
    useFactory: () => {
      const injector = inject(Injector);
      return () => injector.get(RoomPanelService).show('bugReport');
    },
  },
  {
    provide: PANEL_DOCK_DRIVER_LOADER,
    useFactory: () => {
      const injector = inject(Injector);
      return () =>
        injector
          .get(ReloadNoticeService)
          .noticingFailure(() =>
            import('@axe/ui/components/panel-dock-layer/panel-docker').then((m) => injector.get(m.PanelDocker))
          )();
    },
  },
  {
    provide: CHAT_PORTRAIT_LOADER,
    useFactory: () => {
      const injector = inject(Injector);
      return () =>
        injector
          .get(ReloadNoticeService)
          .noticingFailure(() =>
            import('@axe/features/chat/chat-portrait-img/chat-portrait-img.component').then(
              (m) => m.ChatPortraitImageComponent
            )
          )();
    },
  },
  {
    provide: CONTEXT_MENU_LOADER,
    useFactory: () => {
      const injector = inject(Injector);
      return () =>
        injector
          .get(ReloadNoticeService)
          .noticingFailure(() =>
            import('@axe/ui/components/context-menu/context-menu.component').then((m) => m.ContextMenuComponent)
          )();
    },
  },
  {
    provide: TOOLTIP_PANEL_LOADER,
    useFactory: () => {
      const injector = inject(Injector);
      return () =>
        injector
          .get(ReloadNoticeService)
          .noticingFailure(() =>
            import('@axe/features/inventory/overview-panel/overview-panel.component').then(
              (m) => m.OverviewPanelComponent
            )
          )();
    },
  },
  {
    provide: LOAD_FAILURE_NOTICE,
    useFactory: () => {
      const injector = inject(Injector);
      return () => injector.get(ReloadNoticeService).tellReloadNeeded();
    },
  },
];
