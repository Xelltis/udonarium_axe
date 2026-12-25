import { battlefieldZoneTints } from '@axe/domain/tabletop/battlefield/battlefield-blocks';
import { groundRuleOf } from '@axe/domain/tabletop/battlefield/battlefield-climate';
import { BATTLEFIELD_GROUND_IDS, type BattlefieldGroundId } from '@axe/domain/tabletop/battlefield/battlefield-ground';
import {
  BATTLEFIELD_BUILDING_LOOKS,
  type BattlefieldBuildingKind,
} from '@axe/domain/tabletop/battlefield/battlefield-models';
import type { BattlefieldPlan } from '@axe/domain/tabletop/battlefield/battlefield-plan';
import { BATTLEFIELD_COUNTED_AS } from '@axe/domain/tabletop/battlefield/battlefield-summary';
import type { BattlefieldBuilding, BattlefieldFixture } from '@axe/domain/tabletop/battlefield/battlefield-town';
import { mergeMaskToRects } from '@axe/domain/tabletop/dungeon/rect-merge';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import type { MapPoint, MapRect } from '@axe/domain/tabletop/map-blocks';
import type { MapGrid } from '@axe/domain/tabletop/map-grid';
import { mixHex } from '@axe/domain/tabletop/world/sky-dome';
import {
  laidOut,
  type MapPreview,
  type PreviewMark,
  type PreviewRect,
  viewBoxFor,
} from '@axe/features/dungeon-generator/map-preview';

/** How far a building is drawn in from the edges of its lot, in cells, so that two side by side are told apart. */
const LOT_GAP = 0.1;

/**
 * What a kind of ground is drawn as under what is drawn on it: the lot of a house as its street, a well as
 * its square.
 */
function drawnGround(ground: BattlefieldGroundId): BattlefieldGroundId {
  return ground === 'house' ? 'street' : (BATTLEFIELD_COUNTED_AS[ground] ?? ground);
}

/**
 * A battlefield seen from above, every kind of ground in the colour its key shows it in, with its
 * houses by the colours of their roofs, its woods and peaks marked, and, where they are shown on the
 * ground, the places the two sides come up.
 */
export function buildBattlefieldPreview(plan: BattlefieldPlan, showsZones: boolean): MapPreview {
  const grid: MapGrid = { type: plan.request.gridType, sizePx: 1 };
  const cellsOf = (rect: MapRect): MapRect[] => (isHexGrid(grid.type) ? cellByCell(rect) : [rect]);
  const painted = (rect: MapRect, fill: string, opacity?: number): PreviewRect[] =>
    cellsOf(rect).map((cell) => ({ ...laidOut(cell, grid), fill, ...(opacity === undefined ? {} : { opacity }) }));
  const rects = [
    ...groundRects(plan).flatMap(({ ground, rect }) => painted(rect, colorOf(ground, plan))),
    ...plan.towns.flatMap((town) => town.buildings.flatMap((building) => roofRects(building, plan, grid))),
    ...(showsZones ? battlefieldZoneTints(plan) : []).flatMap(({ rect, color, opacity }) =>
      painted(rect, color, opacity)
    ),
  ];
  return { viewBox: viewBoxFor(plan, grid, rects), rects, marks: marksOf(plan, grid) };
}

/** The colour a kind of ground is drawn in on the plan of a battlefield, by the land it lies in. */
function colorOf(ground: BattlefieldGroundId, plan: BattlefieldPlan): string {
  return groundRuleOf(ground, plan.request.makeup.climate).color;
}

function cellByCell({ x, y, w, h }: MapRect): MapRect[] {
  return Array.from({ length: w * h }, (_, at) => ({ x: x + (at % w), y: y + Math.floor(at / w), w: 1, h: 1 }));
}

/** The ground a kind at a time, in as few rectangles as cover each. */
function groundRects(plan: BattlefieldPlan): { ground: BattlefieldGroundId; rect: MapRect }[] {
  const span = Math.max(plan.width, plan.height);
  const drawn = Array.from(plan.ground, (number) => drawnGround(BATTLEFIELD_GROUND_IDS[number]));
  return [...new Set(drawn)].flatMap((ground) => {
    const mask = Uint8Array.from(drawn, (each) => (each === ground ? 1 : 0));
    return mergeMaskToRects(mask, plan.width, plan.height, span).map((rect) => ({ ground, rect }));
  });
}

/** The colour a building is drawn in: that of its roof in a tiled town, and one for all of them in any other. */
function roofColor(kind: BattlefieldBuildingKind, plan: BattlefieldPlan): string {
  return plan.request.townStyle === 'tiled' ? BATTLEFIELD_BUILDING_LOOKS[kind].color : colorOf('house', plan);
}

/**
 * The colours a kind of ground is drawn in on the plan of a battlefield, for the key of it: its own, or
 * of the lots of its buildings those of the roofs there are.
 */
export function battlefieldKeyColors(ground: BattlefieldGroundId, plan: BattlefieldPlan): string[] {
  if (ground !== 'house') return [colorOf(ground, plan)];
  return [...new Set(plan.towns.flatMap((town) => town.buildings.map(({ kind }) => roofColor(kind, plan))))];
}

/** A building by the colour of its roof, over its whole lot on squares and over each of its cells on hexes. */
function roofRects({ kind, rect, cells }: BattlefieldBuilding, plan: BattlefieldPlan, grid: MapGrid): PreviewRect[] {
  const fill = roofColor(kind, plan);
  if (isHexGrid(grid.type)) return cells.map((index) => ({ ...cellRect(index, plan, grid), fill }));
  const { x, y, w, h } = laidOut(rect, grid);
  return [{ x: x + LOT_GAP, y: y + LOT_GAP, w: w - LOT_GAP * 2, h: h - LOT_GAP * 2, fill }];
}

function cellRect(index: number, plan: BattlefieldPlan, grid: MapGrid): MapRect {
  return laidOut({ x: index % plan.width, y: Math.floor(index / plan.width), w: 1, h: 1 }, grid);
}

/** What is marked on every cell of a kind of ground: a tree in a wood, a summit on a peak. */
interface CellMark {
  readonly ground: BattlefieldGroundId;
  /** The colour it is marked in, mixed over that of its ground so that a burnt wood is marked darker and not green. */
  readonly fill: string;
  readonly share: number;
  /** Where in the cell its outline starts, in cells, and how it goes on from there. */
  readonly from: MapPoint;
  readonly outline: string;
}

const CELL_MARKS: readonly CellMark[] = [
  { ground: 'forest', fill: '#0c2614', share: 0.5, from: { x: 0.5, y: 0.1 }, outline: 'l.34 .7h-.68z' },
  { ground: 'peak', fill: '#e9e5df', share: 1, from: { x: 0.5, y: 0.05 }, outline: 'l.45 .85h-.9z' },
];

/** How far across the round mark of what stands in a square is, of what a square as large as its cells would be. */
const ROUND_MARK = 0.7;

/** The marks over the ground, all of one kind as one outline, for as many kinds as there are any of. */
function marksOf(plan: BattlefieldPlan, grid: MapGrid): PreviewMark[] {
  const marked = CELL_MARKS.map(({ ground, fill, share, from, outline }) => {
    const wanted = BATTLEFIELD_GROUND_IDS.indexOf(ground);
    const starts = Array.from(plan.ground).flatMap((number, index) => {
      if (number !== wanted) return [];
      const { x, y } = cellRect(index, plan, grid);
      return [`M${hundredths(x + from.x)} ${hundredths(y + from.y)}${outline}`];
    });
    return { d: starts.join(''), fill: mixHex(colorOf(ground, plan), fill, share) };
  });
  const fixtures = plan.towns.flatMap((town) => town.fixtures.map((fixture) => roundMark(fixture, plan, grid)));
  return [...marked, { d: fixtures.join(''), fill: colorOf('fixture', plan) }].filter(({ d }) => d !== '');
}

/** What stands in a square as a circle over the middle of its cells, the larger the more of them it takes. */
function roundMark({ cells }: BattlefieldFixture, plan: BattlefieldPlan, grid: MapGrid): string {
  const middles = cells.map((index) => {
    const { x, y, w, h } = cellRect(index, plan, grid);
    return { x: x + w / 2, y: y + h / 2 };
  });
  const x = middles.reduce((total, middle) => total + middle.x, 0) / cells.length;
  const y = middles.reduce((total, middle) => total + middle.y, 0) / cells.length;
  const across = hundredths(Math.sqrt(cells.length) * ROUND_MARK);
  const arc = `a${across / 2} ${across / 2} 0 1 0`;
  return `M${hundredths(x - across / 2)} ${hundredths(y)}${arc} ${across} 0${arc} ${-across} 0z`;
}

function hundredths(value: number): number {
  return Math.round(value * 100) / 100;
}
