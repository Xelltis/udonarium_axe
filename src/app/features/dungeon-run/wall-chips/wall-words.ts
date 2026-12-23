import type { HandWallService } from '@axe/application/adventure/hand-wall.service';
import type { SayOfHand } from '@axe/features/dungeon-run/turn-hand-band/hand-tiles';

/** What is told of a wall a hand lays, as it stands now. */
export interface WallSaid {
  /** What there is to press next. */
  readonly hint: string;
  /** How much more of it there is to lay, or how far across it is; empty before it is begun. */
  readonly size: string;
  /** Why it stops short, or may not stand there; empty where nothing is wrong. */
  readonly stop: string;
  /** Whom it harms as it appears; empty where it is nobody. */
  readonly caught: string;
  readonly isOfFriends: boolean;
}

/** What of a wall's laying is told of. */
export type WallTold = Pick<
  HandWallService,
  'stage' | 'choices' | 'drawn' | 'refusal' | 'pushing' | 'caught' | 'pressed'
>;

/** Tells of the wall a hand lays, those it cuts by the names they go by, or nothing where it lays none. */
export function wallSaidOf(walls: WallTold, nameOf: (who: string) => string, say: SayOfHand): WallSaid | null {
  const stage = walls.stage();
  const choices = walls.choices();
  if (!stage || !choices) return null;
  const drawn = walls.drawn();
  const caught = walls.caught();
  const { isRound, turns } = choices;
  const hints = {
    start: isRound ? 'middle' : 'start',
    draw: isRound ? 'rim' : !turns ? 'end' : walls.pressed() > 1 ? 'corner' : 'on',
    push: 'whither',
    spare: 'sparing',
  };
  const size = !drawn
    ? ''
    : drawn.across !== undefined
      ? say('wall.across', { feet: drawn.across })
      : drawn.isOfPanels
        ? say('wall.leftPanels', { panels: drawn.left ?? 0 })
        : say('wall.left', { feet: drawn.left ?? 0 });
  const stop = walls.refusal() ?? drawn?.stop;
  const isShort = stop !== undefined && (stop !== 'bent' || walls.pressed() > 1);
  return {
    hint: say(`wall.${hints[stage]}`, { name: nameOf(walls.pushing()?.who ?? '') }),
    size,
    stop: isShort ? say(`wall.stops.${stop}`) : '',
    caught: !caught ? '' : say(caught.friends > 0 ? 'caught' : 'caughtFoes', { ...caught }),
    isOfFriends: (caught?.friends ?? 0) > 0,
  };
}
