import type { Beat, Fighter, MoveHow } from '@axe/domain/rules5e/battle';
import type { Place } from '@axe/domain/rules5e/battle-ground';

/** Where somebody is now. */
export function placeOf({ at, up }: Fighter): Place {
  return { at, up };
}

/** How somebody went from place to place, where it went anywhere at all, for so many feet of moving. */
function toldOf(who: string, places: readonly Place[], feet: number, how: MoveHow): Beat[] {
  if (places.length < 2) return [];
  const ups = places.map(({ up = 0 }) => up);
  const isLevel = ups.every((up) => up === ups[0]);
  return [{ is: 'walk', who, way: places.map(({ at }) => at), ...(isLevel ? {} : { ups }), feet, how }];
}

/** What is told of somebody that was moved from a place to where it is now: nothing where it is there still. */
export function toldMoved(one: Fighter, from: Place, how: MoveHow): Beat[] {
  const isThere = one.at === from.at && (one.up ?? 0) === (from.up ?? 0);
  return isThere ? [] : toldOf(one.id, [from, placeOf(one)], 0, how);
}

/** The way somebody goes, and those that come along with it, told in pieces around what happens on it. */
export class Trail {
  private piece: Place[];
  private feet = 0;
  private readonly brought = new Map<string, Place[]>();

  constructor(
    private readonly fighter: Fighter,
    private readonly how: MoveHow
  ) {
    this.piece = [placeOf(fighter)];
  }

  /** Has the fighter have come from cell to cell, or straight up or down, to where it is now. */
  come(): void {
    this.piece.push(placeOf(this.fighter));
  }

  /** Has the way the fighter has come since it was last told of have taken so many feet more. */
  took(feet: number): void {
    this.feet += feet;
  }

  /** Has somebody have been brought along from a place to where it is now. */
  bring(one: Fighter, from: Place): void {
    this.brought.set(one.id, [...(this.brought.get(one.id) ?? [from]), placeOf(one)]);
  }

  /** Tells of the way gone since it was last told of, and of those brought along, and begins anew where they are. */
  tell(as: MoveHow = this.how): Beat[] {
    const beats = [
      ...toldOf(this.fighter.id, this.piece, this.feet, as),
      ...[...this.brought].flatMap(([who, places]) => toldOf(who, places, 0, 'along')),
    ];
    this.brought.clear();
    this.piece = [placeOf(this.fighter)];
    this.feet = 0;
    return beats;
  }

  /** Whether it has gone anywhere since its way was last told of. */
  get hasGone(): boolean {
    return this.piece.length > 1;
  }

  /** Takes back the last step of the way not told of yet, and answers where that has it be. */
  back(): Place {
    if (this.hasGone) this.piece.pop();
    return this.piece[this.piece.length - 1];
  }
}
