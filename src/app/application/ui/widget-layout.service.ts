import { inject, Injectable } from '@angular/core';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { clamp } from '@axe/core/util/clamp';
import type { TableRange } from '@axe/domain/ui/panel-dock';

export interface WidgetSpot {
  left: number;
  top: number;
}

export type WidgetLayout = Readonly<Record<string, WidgetSpot>>;

/**
 * Reads remembered widget positions from storage text.
 *
 * An entry without a finite `left` and `top` is dropped, and text that cannot be read gives no
 * positions at all.
 */
export function parseWidgetLayout(raw: string | null): WidgetLayout {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (typeof parsed !== 'object' || parsed === null) return {};

    const layout: Record<string, WidgetSpot> = {};
    for (const [name, spot] of Object.entries(parsed)) {
      const record = spot as Record<string, unknown>;
      if (typeof record?.['left'] !== 'number' || typeof record['top'] !== 'number') continue;
      if (!Number.isFinite(record['left']) || !Number.isFinite(record['top'])) continue;
      layout[name] = { left: record['left'], top: record['top'] };
    }
    return layout;
  } catch {
    return {};
  }
}

@Injectable({ providedIn: 'root' })
export class WidgetLayoutService {
  private readonly dock = inject(PanelDockService);
  private layout: Record<string, WidgetSpot> = { ...parseWidgetLayout(readLocal(STORAGE_KEYS.widgetLayout)) };

  /** Where a widget was last left, or null if it has never been moved. */
  spotOf(name: string): WidgetSpot | null {
    return this.layout[name] ?? null;
  }

  /**
   * Writes where a widget was left, rounded to whole pixels, to localStorage. A non-finite position
   * is ignored.
   */
  remember(name: string, spot: WidgetSpot): void {
    if (!Number.isFinite(spot.left) || !Number.isFinite(spot.top)) return;
    this.layout = { ...this.layout, [name]: { left: Math.round(spot.left), top: Math.round(spot.top) } };
    writeLocal(STORAGE_KEYS.widgetLayout, JSON.stringify(this.layout));
  }

  /** Forgets where a widget was left, so it goes back to its default place. */
  forget(name: string): void {
    const { [name]: _removed, ...rest } = this.layout;
    this.layout = rest;
    writeLocal(STORAGE_KEYS.widgetLayout, JSON.stringify(this.layout));
  }

  /**
   * A position for a widget of the given size, pulled back so it stays at least 8px inside the
   * table's part of the screen: the window, less the panels docked at its sides.
   */
  keepInView(spot: WidgetSpot, width: number, height: number): WidgetSpot {
    return keepInRange(spot, width, height, this.dock.tableRange(), 8);
  }
}

/**
 * A position for a box of the given size, pulled back so it stays at least `margin` inside the
 * range; one too large for it is kept to its top left.
 */
export function keepInRange(
  spot: WidgetSpot,
  width: number,
  height: number,
  range: TableRange,
  margin: number
): WidgetSpot {
  const left = range.left + margin;
  const top = range.top + margin;
  return {
    left: clamp(spot.left, left, Math.max(left, range.right - width - margin)),
    top: clamp(spot.top, top, Math.max(top, range.bottom - height - margin)),
  };
}
