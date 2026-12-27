import { TestBed } from '@angular/core/testing';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';

/** Has the table's part of the screen be `width` px wide, with nothing docked, for what is fitted to it. */
export function layTableWide(width: number, height = 900): void {
  const range = { left: 0, top: 0, right: width, bottom: height, width, height };
  Object.defineProperty(TestBed.inject(PanelDockService), 'tableRange', { configurable: true, value: () => range });
}
