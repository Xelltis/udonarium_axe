import { SheetLayout } from '@axe/domain/character/import/sheet-layout';

type Layouts = Readonly<Record<string, SheetLayout>>;

let archive: Layouts = {};
let warehouse: Layouts = {};
let ytsheet: Layouts = {};
let loading: Promise<void> | null = null;

/**
 * Loads how the pages of the sheet services lay their sheets out, once; later calls share the same promise.
 *
 * The tables are large and only wanted when importing, so they load apart from the main bundle. Until this
 * resolves, no system has a layout.
 */
export function loadSheetLayouts(): Promise<void> {
  loading ??= Promise.all([
    import('@axe/domain/character/import/layouts/charasheet-layouts.generated'),
    import('@axe/domain/character/import/layouts/appspot-layouts.generated'),
    import('@axe/domain/character/import/layouts/ytsheet-layouts.generated'),
    import('@axe/domain/character/import/layouts/ytsheet-documented-layouts'),
  ]).then(([charasheet, appspot, sheets, documented]) => {
    archive = charasheet.LAYOUTS;
    warehouse = appspot.LAYOUTS;
    const swordWorld = [...sheets.LAYOUTS['sw2.0'], ...documented.YTSHEET_SWORD_WORLD_LAYOUT];
    const layouts: Layouts = {
      ...sheets.LAYOUTS,
      dx3rd: documented.YTSHEET_DX3_LAYOUT,
      gc: [...documented.YTSHEET_GRANCREST_LAYOUT, ...sheets.LAYOUTS['gc']],
      'sw2.0': swordWorld,
      'sw2.5': swordWorld,
    };
    ytsheet = Object.fromEntries(
      Object.entries(layouts).map(([system, layout]) => [system, [...layout, ...documented.YTSHEET_TOTALS]])
    );
  });
  return loading;
}

/** The layout of a system at the sheet archive, by the token its sheets give. Undefined for one not known. */
export function charasheetLayout(game: string): SheetLayout | undefined {
  return archive[game];
}

/** The layout of a system at the sheet warehouse, by its slug. Undefined for one not known. */
export function appspotLayout(slug: string): SheetLayout | undefined {
  return warehouse[slug];
}

/** The layout of a system of the sheet service, by its place in the service's addresses. Undefined for one not known. */
export function ytsheetLayout(system: string): SheetLayout | undefined {
  return ytsheet[system];
}
