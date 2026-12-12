import { inject, Injector, Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { PANEL_DOCK_DRIVER_LOADER } from '@axe/application/ui/panel-dock-driver';
import { DOCK_SIDES, type DockColumns, type PanelDocking } from '@axe/domain/ui/panel-dock';
import { PanelDocker } from '@axe/ui/components/panel-dock-layer/panel-docker';

const standing = new WeakMap<PanelDockService, () => void>();

/**
 * Stands in for panels docked at the sides of the screen, so that the columns are drawn as wide as
 * asked, for a spec of what is drawn beside docked panels: none at a side asked for nothing. Asked
 * again, the stand-ins of the last ask go first.
 */
export function dockStandIns(widths: Partial<DockColumns>): void {
  const dock = TestBed.inject(PanelDockService);
  standing.get(dock)?.();
  const undo: (() => void)[] = [];
  for (const side of DOCK_SIDES) {
    const width = widths[side] ?? 0;
    if (!(width > 0)) continue;
    const docking: PanelDocking = { spot: { side, order: 0 }, before: { left: 0, top: 0, width, height: 300 } };
    undo.push(dock.register({ docking: () => docking, isFolded: () => false }));
    dock.setColumnWidth(side, width);
  }
  standing.set(dock, () => undo.forEach((off) => off()));
}

/** Hands the docking code in the way the app fetches it, for a spec whose panels are docked. */
export const DOCKING_PROVIDERS: Provider[] = [
  {
    provide: PANEL_DOCK_DRIVER_LOADER,
    useFactory: () => {
      const injector = inject(Injector);
      return () => Promise.resolve(injector.get(PanelDocker));
    },
  },
];

/**
 * Hands the docking code in only once the spec says it comes, for a spec of what is carried while the
 * app is still fetching it. `arrive` hands it in and waits until it is at hand.
 */
export function lateDocking(): { providers: Provider[]; arrive: () => Promise<void> } {
  let hand: (() => void) | null = null;
  return {
    providers: [
      {
        provide: PANEL_DOCK_DRIVER_LOADER,
        useFactory: () => {
          const injector = inject(Injector);
          return () => new Promise<PanelDocker>((ok) => (hand = () => ok(injector.get(PanelDocker))));
        },
      },
    ],
    arrive: async () => {
      hand?.();
      await TestBed.inject(PanelDockService).load();
    },
  };
}

/** Fetches the docking code a spec hands in (see `DOCKING_PROVIDERS`), so that panels may be docked from then on. */
export async function dockingAtHand(): Promise<PanelDocker> {
  await TestBed.inject(PanelDockService).load();
  return TestBed.inject(PanelDocker);
}
