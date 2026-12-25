import type { TranslateFn } from '@axe/application/i18n/translate.token';
import type { PanelService } from '@axe/application/ui/panel.service';
import { panelOptionAt, type PointerPanelBox, sheetPanelBox } from '@axe/application/ui/sheet-panel';
import type { GameCharacter } from '@axe/domain/character/game-character';

/** What opening a panel about the parts of a body takes. */
export interface PartPanelOpener {
  readonly panels: PanelService;
  readonly t: TranslateFn;
  /** Where on the screen the panel is opened from. */
  readonly at: { readonly x: number; readonly y: number };
  /** The name of the body as this reader is shown it. */
  readonly bodyName: string;
}

/** Where the panel of a body's parts sits: to the right of the pointer, leaving the body and the rows under it in sight. */
const SETUP_BOX: PointerPanelBox = { width: 420, height: 480, reachLeft: -90, reachUp: 200 };

/** Opens the panel the parts of a body are made and set in, one panel for each body. */
export function openPartSetup(opener: PartPanelOpener, body: GameCharacter): void {
  opener.panels.openLazy(
    () =>
      import('@axe/features/character/part-setup/part-setup-panel.component').then(
        (loaded) => loaded.PartSetupPanelComponent
      ),
    {
      title: opener.t('feature.ride.part.setup.title', { name: opener.bodyName }),
      ...panelOptionAt(opener.at, SETUP_BOX),
      single: `part-setup:${body.identifier}`,
      about: body,
    },
    (component) => component.bodyIdentifier.set(body.identifier)
  );
}

/** Opens where the parts of a body are drawn on its picture worked on, the part given chosen. */
export function openPartLook(opener: PartPanelOpener, body: GameCharacter, part: GameCharacter | null): void {
  opener.panels.openLazy(
    () =>
      import('@axe/features/character/part-look-editor/part-look-editor.component').then(
        (loaded) => loaded.PartLookEditorComponent
      ),
    {
      title: opener.t('feature.ride.part.look.title', { name: opener.bodyName }),
      ...sheetPanelBox(opener.at, 380, 560),
      about: body,
    },
    (component) => {
      component.bodyIdentifier.set(body.identifier);
      if (part) component.partIdentifier.set(part.identifier);
    }
  );
}
