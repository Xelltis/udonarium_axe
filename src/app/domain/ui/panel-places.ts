import { keptRoomPanelName, type StandingRoomPanelName } from '@axe/domain/ui/room-panel';

/** Where a panel stood floating on the table and how large, in px. */
export interface PanelPlace {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Where each of the room's panels opened by its name last stood, by that name, as this browser
 * remembers it: the panel opens there again (see `ScreenPlacesService.recall`).
 */
export type PanelPlaces = Readonly<Partial<Record<StandingRoomPanelName, PanelPlace>>>;

export const NO_PANEL_PLACES: PanelPlaces = {};

/** The least a place remembered may be across or down, as a panel is never drawn smaller. */
const LEAST_SIDE_PX = 40;

/**
 * The places kept in this browser, from what was written: a place that is not four finite numbers,
 * is drawn smaller than a panel may be, or is kept for a name no panel goes by is left out, and what
 * cannot be read at all is no place. A place kept by the name a panel went by before another took it in
 * is the place of that one, unless one is kept by its own name (see `keptRoomPanelName`).
 */
export function readPanelPlaces(raw: string | null): PanelPlaces {
  if (!raw) return NO_PANEL_PLACES;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return NO_PANEL_PLACES;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return NO_PANEL_PLACES;
  const places: Partial<Record<StandingRoomPanelName, PanelPlace>> = {};
  for (const [kept, value] of Object.entries(parsed)) {
    const place = readPlace(value);
    const name = keptRoomPanelName(kept);
    if (place && name && (kept === name || !(name in places))) places[name] = place;
  }
  return places;
}

/** What is written to keep the places in this browser. */
export function writePanelPlaces(places: PanelPlaces): string {
  return JSON.stringify(places);
}

/** The places with a panel's place put in, in px rounded to the whole, over any kept for it before. */
export function withPanelPlace(places: PanelPlaces, name: StandingRoomPanelName, place: PanelPlace): PanelPlaces {
  return {
    ...places,
    [name]: {
      left: Math.round(place.left),
      top: Math.round(place.top),
      width: Math.round(place.width),
      height: Math.round(place.height),
    },
  };
}

/** Whether two places stand at the same whole px and are as large. */
export function samePanelPlace(one: PanelPlace, other: PanelPlace): boolean {
  return (
    Math.round(one.left) === Math.round(other.left) &&
    Math.round(one.top) === Math.round(other.top) &&
    Math.round(one.width) === Math.round(other.width) &&
    Math.round(one.height) === Math.round(other.height)
  );
}

function readPlace(value: unknown): PanelPlace | null {
  if (typeof value !== 'object' || value === null) return null;
  const { left, top, width, height } = value as Record<string, unknown>;
  const finite = [left, top, width, height].every((side) => typeof side === 'number' && Number.isFinite(side));
  if (!finite) return null;
  const place = { left, top, width, height } as PanelPlace;
  return place.width >= LEAST_SIDE_PX && place.height >= LEAST_SIDE_PX ? place : null;
}
