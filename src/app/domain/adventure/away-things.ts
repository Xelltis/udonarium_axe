import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { GameCharacter } from '@axe/domain/character/game-character';
import { Coin } from '@axe/domain/coin/coin';
import { DiceSymbol } from '@axe/domain/dice/dice-symbol';
import { EffectField } from '@axe/domain/effect/effect-field';
import { RangeArea } from '@axe/domain/tabletop/range';
import { TableRuler } from '@axe/domain/tabletop/table-ruler';
import type { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { TextNote } from '@axe/domain/tabletop/text-note';

/**
 * Where what stood about the room's tables waits while the room is down a dungeon.
 *
 * Pieces, cards, dice and notes stand on every table of the room at once, so they would lie about the
 * halls of a dungeon nobody brought them into. They are kept where they stood under a place no table
 * draws, as what the master puts out of sight is (see `CONCEALED_LOCATION`), and a piece may be brought in
 * from the shared inventory, which lists whatever is in a place it does not know.
 */
export const AWAY_LOCATION = 'away';

const KINDS = [GameCharacter, CardStack, Card, DiceSymbol, Coin, TextNote, RangeArea, TableRuler, EffectField];

function thingsAt(place: string): TabletopObject[] {
  return KINDS.flatMap((kind) => ObjectStore.instance.getObjects<TabletopObject>(kind)).filter(
    (thing) => thing.location.name === place
  );
}

/** Puts away everything that stands about the tables of the room, but for the pieces that go down. */
export function putThingsAway(stays: readonly GameCharacter[]): void {
  GameObject.batch(() => {
    for (const thing of thingsAt('table')) {
      if (!stays.includes(thing as GameCharacter)) thing.location = { ...thing.location, name: AWAY_LOCATION };
    }
  });
}

/** Sets everything put away back where it stood. */
export function bringThingsBack(): void {
  GameObject.batch(() => {
    for (const thing of thingsAt(AWAY_LOCATION)) thing.location = { ...thing.location, name: 'table' };
  });
}
