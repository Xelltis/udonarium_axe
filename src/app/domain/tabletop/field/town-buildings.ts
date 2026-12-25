import type { TownPlan } from '@axe/domain/tabletop/field/field-atmosphere';
import type { MapPoint, MapRect } from '@axe/domain/tabletop/map-blocks';

/*
 * How a building of a town is put together: the boxes it is massed of and what stands on its roofs. A
 * street of boxes each as wide as its lot and flat on top reads as a row of bricks, so a tall one is set
 * back from its street, stepped, built in two wings of unlike height or given a lift room over its roof.
 */

/** One box of a building: the ground it covers, and how high its foot and its roof are, in cells over the board. */
export interface BuildingMass extends MapRect {
  readonly foot: number;
  readonly top: number;
}

/** What stands on the roofs of a town. A tub is a tank of wooden staves. */
export const ROOF_THING_IDS = [
  'plant',
  'stair',
  'tank',
  'tub',
  'antenna',
  'chiller',
  'solar',
  'billboard',
  'hologram',
  'helipad',
  'garden',
] as const;
export type RoofThingId = (typeof ROOF_THING_IDS)[number];

/** One thing standing on a roof: the cells it covers, how high that roof is, and which way it faces. */
export interface RoofThing extends MapRect {
  readonly kind: RoofThingId;
  readonly foot: number;
  /** How far it is turned from facing south, in degrees clockwise. */
  readonly turn: number;
}

/** How many cells across and deep each thing is as it faces south, and whether it stands at the edge of its roof, looking out. */
const ROOF_THING_CELLS: Readonly<
  Record<RoofThingId, { readonly w: number; readonly h: number; readonly atEdge?: true }>
> = {
  plant: { w: 1, h: 1 },
  stair: { w: 1, h: 1 },
  tank: { w: 1, h: 1 },
  tub: { w: 1, h: 1 },
  antenna: { w: 1, h: 1 },
  chiller: { w: 2, h: 1 },
  solar: { w: 2, h: 1 },
  billboard: { w: 2, h: 1, atEdge: true },
  hologram: { w: 2, h: 1, atEdge: true },
  helipad: { w: 3, h: 3 },
  garden: { w: 2, h: 2 },
};

/** How a building is massed: one box, a tower on a podium, steps, two wings, or a box with a lift room over it. */
export const BUILDING_FORM_IDS = ['block', 'podium', 'stepped', 'wings', 'core'] as const;
export type BuildingFormId = (typeof BUILDING_FORM_IDS)[number];

/** How tall a building has to be, in cells, before it is built in wings or with a room over its roof, unless its town says. */
const WORTH_SHAPING = 3.5;
/** How much of a building its lower wing is as tall as, at the least. */
const LEAST_WING = 0.45;
/** How many places are tried for a thing on a roof before it is left out. */
const ROOF_TRIES = 14;
/** How tall a building has to be, in cells, for anyone to land on it. */
const LANDED_ON = 5.5;

/** One of several by its weight, or null where none has any. */
export function weighed<Id extends string>(weights: Partial<Record<Id, number>>, rng: () => number): Id | null {
  const entries = (Object.entries(weights) as [Id, number][]).filter(([, weight]) => weight > 0);
  let left = rng() * entries.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [id, weight] of entries) {
    left -= weight;
    if (left < 0) return id;
  }
  return entries[entries.length - 1]?.[0] ?? null;
}

/** Which of the forms a town builds in a lot of this size may be built in to this height. */
function formsFor(lot: MapRect, tall: number, plan: TownPlan): Partial<Record<BuildingFormId, number>> {
  const forms = plan.forms ?? {};
  const isSetBack = plan.setbackAbove !== undefined && tall > plan.setbackAbove && lot.w >= 4 && lot.h >= 4;
  const isShaped = tall >= (plan.shapedAbove ?? WORTH_SHAPING);
  return {
    block: forms.block ?? (Object.keys(forms).length > 0 ? 0 : 1),
    podium: isSetBack ? forms.podium : 0,
    stepped: isSetBack ? forms.stepped : 0,
    wings: isShaped && Math.max(lot.w, lot.h) >= 4 ? forms.wings : 0,
    core: isShaped && lot.w * lot.h >= 6 ? forms.core : 0,
  };
}

/** The boxes a building of this height is massed of on its lot, the lowest first. */
export function massesOf(lot: MapRect, tall: number, plan: TownPlan, rng: () => number): BuildingMass[] {
  const { x, y, w, h } = lot;
  switch (weighed(formsFor(lot, tall, plan), rng)) {
    case 'podium': {
      const podium = 1 + Math.floor(rng() * 2);
      return [
        { x, y, w, h, foot: 0, top: podium },
        { x: x + 1, y: y + 1, w: w - 2, h: h - 2, foot: podium, top: tall },
      ];
    }
    case 'stepped': {
      const [east, south] = [rng() < 0.5 ? 1 : 0, rng() < 0.5 ? 1 : 0];
      const [first, second] = [Math.max(1, Math.round(tall * 0.45)), Math.max(2, Math.round(tall * 0.75))];
      return [
        { x, y, w, h, foot: 0, top: first },
        { x: x + east, y: y + south, w: w - 1, h: h - 1, foot: first, top: second },
        { x: x + east, y: y + south, w: w - 2, h: h - 2, foot: second, top: tall },
      ];
    }
    case 'wings': {
      const isAcross = w >= h;
      const length = isAcross ? w : h;
      const cut = 2 + Math.floor(rng() * (length - 3));
      const low = Math.max(tall * LEAST_WING, tall - 1 - Math.floor(rng() * 2));
      const isFirstLow = rng() < 0.5;
      const wing = (from: number, size: number, top: number): BuildingMass => ({
        ...(isAcross ? { x: x + from, y, w: size, h } : { x, y: y + from, w, h: size }),
        foot: 0,
        top,
      });
      return [wing(0, cut, isFirstLow ? low : tall), wing(cut, length - cut, isFirstLow ? tall : low)];
    }
    case 'core': {
      const wide = w >= 4 && rng() < 0.6 ? 2 : 1;
      const at = { x: x + Math.floor(rng() * (w - wide + 1)), y: y + Math.floor(rng() * h) };
      return [
        { x, y, w, h, foot: 0, top: tall - 1 },
        { ...at, w: wide, h: 1, foot: tall - 1, top: tall },
      ];
    }
    default:
      return [{ x, y, w, h, foot: 0, top: tall }];
  }
}

/** Whether a cell lies within a rectangle. */
function isWithin({ x, y }: MapPoint, rect: MapRect): boolean {
  return x >= rect.x && y >= rect.y && x < rect.x + rect.w && y < rect.y + rect.h;
}

/** How tall a building stands over a cell of its lot, in cells: nothing where none of its boxes covers it. */
export function heightOverCell(masses: readonly BuildingMass[], cell: MapPoint): number {
  return masses.reduce((most, mass) => (isWithin(cell, mass) ? Math.max(most, mass.top) : most), 0);
}

/**
 * What stands on the roofs of a building: as many things as its town puts on one, each clear of the next
 * and of whatever rises through the roof it is on, most of them on its highest. A sign stands at the edge
 * of its roof, looking out over the street.
 */
export function roofThingsOf(masses: readonly BuildingMass[], plan: TownPlan, rng: () => number): RoofThing[] {
  const { roof } = plan;
  if (!roof || rng() * 100 >= roof.share) return [];
  const things: RoofThing[] = [];
  const tallest = Math.max(...masses.map(({ top }) => top));
  const count = 1 + Math.floor(rng() * roof.most);
  for (let thing = 0; thing < count; thing++) {
    const kind = weighed({ ...roof.things, ...(tallest < LANDED_ON ? { helipad: 0 } : {}) }, rng);
    if (!kind) return things;
    const placed = placeOnRoof(kind, masses, things, tallest, rng);
    if (placed) things.push(placed);
  }
  return things;
}

function placeOnRoof(
  kind: RoofThingId,
  masses: readonly BuildingMass[],
  others: readonly RoofThing[],
  tallest: number,
  rng: () => number
): RoofThing | null {
  const { w, h, atEdge } = ROOF_THING_CELLS[kind];
  for (let tries = 0; tries < ROOF_TRIES; tries++) {
    const highest = masses.filter(({ top }) => top === tallest);
    const roofs = tries < ROOF_TRIES / 2 || kind === 'helipad' ? highest : masses;
    const roof = roofs[Math.floor(rng() * roofs.length)];
    const quarter = Math.floor(rng() * 4);
    const size = quarter % 2 === 0 ? { w, h } : { w: h, h: w };
    if (size.w > roof.w || size.h > roof.h) continue;
    const rect = {
      x: roof.x + Math.floor(rng() * (roof.w - size.w + 1)),
      y: roof.y + Math.floor(rng() * (roof.h - size.h + 1)),
      ...size,
    };
    if (atEdge) {
      if (quarter === 0) rect.y = roof.y + roof.h - size.h;
      if (quarter === 1) rect.x = roof.x;
      if (quarter === 2) rect.y = roof.y;
      if (quarter === 3) rect.x = roof.x + roof.w - size.w;
    }
    const cells = Array.from({ length: rect.w * rect.h }, (_unused, at) => ({
      x: rect.x + (at % rect.w),
      y: rect.y + Math.floor(at / rect.w),
    }));
    const isClear = cells.every(
      (cell) => heightOverCell(masses, cell) === roof.top && !others.some((other) => isWithin(cell, other))
    );
    if (isClear) return { ...rect, kind, foot: roof.top, turn: quarter * 90 };
  }
  return null;
}
