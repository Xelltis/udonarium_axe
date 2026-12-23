import type { HandPlacesService } from '@axe/application/adventure/hand-places.service';
import type { PlacesPut } from '@axe/domain/rules5e/hand-places';
import type { SayOfHand } from '@axe/features/dungeon-run/turn-hand-band/hand-tiles';

/** What is told of the places a hand puts a spell at one by one. */
export interface PlacesSaid {
  /** What a press does next. */
  readonly hint: string;
  /** How many of them there are, of how many there may be. */
  readonly count: string;
  /** Why it may not be cast at them as they are; empty where it may, or where there is none yet. */
  readonly stop: string;
}

/** What of the places is told of. */
export type PlacesTold = Pick<HandPlacesService, 'isPutting' | 'points' | 'most' | 'isFull' | 'so'>;

/** Tells of the places a hand puts a spell at one by one, or nothing where it puts none. */
export function placesSaidOf(places: PlacesTold, say: SayOfHand): PlacesSaid | null {
  const so = places.so();
  if (!places.isPutting() || !so) return null;
  const count = places.points().length;
  const what = say(`places.${so.what}`);
  return {
    hint: say(count < 1 ? 'choosePlace' : places.isFull() ? 'places.full' : 'places.more'),
    count: say('places.count', { what, count, most: places.most() }),
    stop: count < 1 ? '' : stopOf(so, what, say),
  };
}

/** Why a spell may not be cast at its places as they are: one lies away from the rest, or there are too few of them. */
function stopOf({ stray, asked, missing }: PlacesPut, what: string, say: SayOfHand): string {
  if (stray.length > 0)
    return say(`places.${asked.joined ?? 'apart'}`, { what, ...(asked.apart ? { feet: asked.apart } : {}) });
  return missing > 0 ? say('places.missing', { what, count: missing }) : '';
}
