import { inject, Injectable } from '@angular/core';
import type { AdventureBoard } from '@axe/application/adventure/adventure-board.service';
import { AdventureCalledService } from '@axe/application/adventure/adventure-called.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { readRulesKey } from '@axe/domain/adventure/rules-key';
import type { RunCast } from '@axe/domain/adventure/run-board';
import { cladBy, readRunPouch } from '@axe/domain/adventure/run-pouch';
import type { Goods } from '@axe/domain/rules5e/gear-goods';
import { thoseOn } from '@axe/domain/rules5e/mounted';
import { bringIn, type Called, roomFor } from '@axe/domain/rules5e/summons';
import { type AnimalId, animalWare, isAnimalId } from '@axe/domain/rules5e/wares';

/** The animals of a party by the wares they are: how many there are of each kind, and how many could be sold. */
export interface Stable {
  readonly had: Goods;
  readonly free: Goods;
}

/**
 * The animals a party has bought: each goes with it as a piece of its own, played by whoever plays the one it was bought
 * for, and leaves the floor as it is sold. Neither one a spell called up is the party’s to sell nor one that is ridden.
 *
 * Whoever asks writes to the room, so that it is asked inside one writing with what is paid for them.
 */
@Injectable({ providedIn: 'root' })
export class AdventureStableService {
  private readonly called = inject(AdventureCalledService);
  private readonly fights = inject(AdventureFightService);

  /** The animals the party has. */
  of(board: AdventureBoard): Stable {
    const [had, free]: Record<string, number>[] = [{}, {}];
    for (const { fighter, animal } of animalsOf(board)) {
      const id = animalWare(animal);
      had[id] = (had[id] ?? 0) + 1;
      free[id] = (free[id] ?? 0) + (thoseOn(board.battle, fighter).length > 0 ? 0 : 1);
    }
    return { had, free };
  }

  /** Whether there is room about one of the party for so many animals of a kind to come and stand. */
  hasRoomFor(board: AdventureBoard, one: RunCast, animal: AnimalId, count: number): boolean {
    return this.placesFor(board, one, animal, count).length === count;
  }

  /** Has so many animals of a kind come to go with the party, beside the one of it they are for. */
  bring(board: AdventureBoard, one: RunCast, animal: AnimalId, count: number): void {
    const { battle } = board;
    const by = { id: one.mark, side: one.fighter.side };
    const [called] = this.calledAs(board, animal, 1);
    for (const at of this.placesFor(board, one, animal, count)) {
      const asked = { at, initiative: 0, spell: '' };
      this.called.come(board, bringIn(battle, by, called, asked, this.fights.draw).beat);
    }
  }

  /**
   * The marks of so many animals of a kind that go as they are sold: those nobody sits on, and of these the ones with
   * nothing on them before the rest.
   */
  goingOf(board: AdventureBoard, animal: AnimalId, count: number): string[] {
    const pouch = readRunPouch(board.run.pouch);
    const idle = animalsOf(board).filter(
      (one) => one.animal === animal && thoseOn(board.battle, one.fighter).length < 1
    );
    return idle
      .map(({ mark }) => mark)
      .sort((a, b) => cladBy(pouch, a).length - cladBy(pouch, b).length)
      .slice(0, count);
  }

  /** Has some animals leave the party for good. */
  send(board: AdventureBoard, marks: readonly string[]): void {
    for (const who of marks) this.called.come(board, { is: 'vanish', who });
  }

  private placesFor(board: AdventureBoard, { fighter }: RunCast, animal: AnimalId, count: number): number[] {
    return roomFor(board.battle, fighter, this.calledAs(board, animal, count), fighter.at);
  }

  private calledAs({ shelf }: AdventureBoard, animal: AnimalId, count: number): Called[] {
    const creature = shelf.creatureOf({ edition: shelf.edition, monster: animal });
    return creature ? Array.from({ length: count }, () => ({ called: { id: animal }, creature })) : [];
  }
}

/** Those animals that go with the party on a board and are its own, each with the kind it is of. */
function animalsOf({ cast }: AdventureBoard): (RunCast & { readonly animal: AnimalId })[] {
  return cast.flatMap((one) => {
    const key = readRulesKey(one.piece.rulesKey);
    const animal = key && 'monster' in key ? key.monster : '';
    const isOwn = one.ally && !one.fighter.called && !one.fighter.dead;
    return isOwn && isAnimalId(animal) ? [{ ...one, animal }] : [];
  });
}
