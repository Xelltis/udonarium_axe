import type { PanelDockService } from '@axe/application/ui/panel-dock.service';
import type { WidgetLayoutService, WidgetSpot } from '@axe/application/ui/widget-layout.service';
import { keptAcross, keptDown } from '@axe/domain/ui/panel-dock';

export const WIDGET_CLOCK = 'clock';
export const WIDGET_GAME_CLOCK = 'gameClock';
export const WIDGET_COMPASS = 'compass';
export const WIDGET_CONNECTION_QUALITY = 'connectionQuality';
export const WIDGET_VOTE = 'vote';
export const WIDGET_RENDER_STATS = 'renderStats';
export const WIDGET_HOTBAR = 'hotbar';
export const WIDGET_ROOM_RESTORE = 'roomRestore';
export const WIDGET_SCENARIO_STEPS = 'scenarioSteps';
export const WIDGET_FAB = 'fab';
export const WIDGET_PLACE_DOCK = 'placeDock';
export const WIDGET_PL_TOOLBAR = 'plToolbar';
export const WIDGET_GM_TOOLBAR = 'gmToolbar';
export const WIDGET_MINI_PLAYER = 'miniPlayer';
export const WIDGET_HAND_RAIL = 'handRail';
export const WIDGET_TURN_BAR = 'turnBar';
export const WIDGET_PROGRESS_CLOCKS = 'progressClocks';
export const WIDGET_SEAT_VIEW = 'seatView';
export const WIDGET_STOREY_VIEW = 'storeyView';
export const WIDGET_SAFETY = 'safetySignal';
export const WIDGET_STAGE = 'stage';

/**
 * Puts a widget element where it was last left, or at its fallback place, kept inside the table's
 * part of the screen.
 */
export function placeWidget(
  layout: WidgetLayoutService,
  name: string,
  element: HTMLElement,
  fallback: () => { left: number; top: number }
): void {
  const remembered = layout.spotOf(name);
  const spot = layout.keepInView(remembered ?? fallback(), element.offsetWidth, element.offsetHeight);
  element.style.left = `${spot.left}px`;
  element.style.top = `${spot.top}px`;
}

/**
 * Records where a widget element now stands.
 *
 * Its inline pixel position is used where it has one, and its bounding box otherwise. An element
 * with no size, such as one not drawn, records nothing.
 */
export function rememberWidget(layout: WidgetLayoutService, name: string, element: HTMLElement): void {
  const spot = writtenSpot(element);
  if (spot) {
    layout.remember(name, spot);
    return;
  }

  const bounds = element.getBoundingClientRect();
  if (bounds.width < 1 && bounds.height < 1) return;
  layout.remember(name, { left: bounds.left, top: bounds.top });
}

/** Where an element has been put, read from the pixels written on it; null where none were. */
export function writtenSpot(element: HTMLElement): WidgetSpot | null {
  const left = pixelsOf(element.style.left);
  const top = pixelsOf(element.style.top);
  return left !== null && top !== null ? { left, top } : null;
}

/** Stops an element being dragged at the edge of the panels docked at the table's edges, where any are. */
export function keepOffDockedColumns(element: HTMLElement, dock: PanelDockService): void {
  if (!dock.docked()) return;
  const range = dock.tableRange();
  const left = pixelsOf(element.style.left);
  if (left !== null) element.style.left = `${keptAcross(left, element.offsetWidth, range, 0)}px`;
  const top = pixelsOf(element.style.top);
  if (top !== null) element.style.top = `${keptDown(top, element.offsetHeight, range, 0)}px`;
}

function pixelsOf(value: string): number | null {
  if (!value.endsWith('px')) return null;
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : null;
}
