import type { TableAmbience } from '@axe/domain/tabletop/table-ambience';
import type { WaterArea } from '@axe/domain/tabletop/water/water-cells';

/** The body of water an area laid on a table with cells so wide is, in table pixels. */
export function waterAreaOf(area: TableAmbience, gridSize: number): WaterArea {
  const floorPx = area.posZ + area.altitude * gridSize;
  return {
    identifier: area.identifier,
    left: area.location.x,
    top: area.location.y,
    width: Math.max(1, area.width) * gridSize,
    height: Math.max(1, area.height) * gridSize,
    floorPx,
    surfacePx: floorPx + area.surface * gridSize,
    color: area.color,
    density: area.density,
    turbidity: area.murk,
    dirt: area.dirt,
    leaves: area.leaves,
    flowSpeed: area.flow,
    flowDirection: area.flowHeading,
    ice: area.ice,
  };
}
