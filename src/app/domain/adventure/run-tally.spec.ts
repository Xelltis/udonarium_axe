import type { RunBand } from '@axe/domain/adventure/run-records';
import { BEAT_MS, felledOf, hoursAndMinutes, playedUntil, readRunTally } from '@axe/domain/adventure/run-tally';
import { GRAVEYARD_LOCATION } from '@axe/domain/character/character-control';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement } from '@axe/domain/data/data-element';

describe('run-tally', () => {
  it('reads what a party has done, and nothing out of what says nothing', () => {
    const tally = { foes: 12, bosses: 1, floors: 2, ms: 90_000 };
    expect(readRunTally(JSON.stringify(tally))).toEqual(tally);
    const nothing = { foes: 0, bosses: 0, floors: 0, ms: 0 };
    expect(['', undefined, '[]', '{"foes":"many","bosses":-1,"ms":null}', '{'].map(readRunTally)).toEqual(
      Array.from({ length: 5 }, () => nothing)
    );
  });

  it('counts those felled whether they lie yet or not, and a boss with all who stood by it', () => {
    const pieces: GameCharacter[] = [];
    const foe = (mark: string, hp: number | '', place = 'table'): void => {
      const piece = GameCharacter.create(mark, 1, '');
      for (const child of [...piece.detailDataElement!.children]) child.destroy();
      const field = DataElement.create('HP', 9, { type: 'numberResource', currentValue: hp });
      field.setAttribute('cs-rules-field', 'hp');
      piece.detailDataElement!.appendChild(field);
      piece.sceneKey = mark;
      piece.location = { name: place, x: 0, y: 0 };
      pieces.push(piece);
    };
    foe('hale', 9);
    foe('fallen', 0);
    foe('buried', 4, GRAVEYARD_LOCATION);
    foe('blank', '');
    foe('chief', -2);
    const band = (id: string, boss: boolean, ...marks: string[]): RunBand => ({
      id,
      room: 0,
      mood: 'guard',
      boss,
      pieces: marks,
      roused: true,
    });

    expect(felledOf([band('1', false, 'hale', 'fallen', 'buried', 'blank', 'gone')], pieces)).toEqual({
      foes: 2,
      bosses: 0,
    });
    expect(felledOf([band('1', true, 'chief', 'fallen')], pieces)).toEqual({ foes: 2, bosses: 1 });
    expect(felledOf([band('1', true, 'chief', 'hale')], pieces)).toEqual({ foes: 1, bosses: 0 });
    const spared = new Set(['hale']);
    expect(felledOf([band('1', true, 'chief', 'hale')], pieces, new Set(), spared)).toEqual({ foes: 2, bosses: 1 });
    expect(felledOf([{ ...band('1', true, 'hale'), woken: true }], pieces)).toEqual({ foes: 1, bosses: 1 });
    for (const piece of pieces) piece.destroy();
  });

  it('counts the time between one writing down and the next, and none of what the room stood empty', () => {
    const then = 1_000_000;
    expect(playedUntil(500, then, then + BEAT_MS)).toBe(500 + BEAT_MS);
    expect(playedUntil(500, then, then + 3 * BEAT_MS)).toBe(500 + 3 * BEAT_MS);
    expect(playedUntil(500, then, then + 3 * BEAT_MS + 1)).toBe(500);
    expect(playedUntil(500, then, then - 1)).toBe(500);
    expect(playedUntil(500, 0, 100)).toBe(500);
  });

  it('tells a time in hours and minutes, the shortest of them as a minute', () => {
    const told = [0, 20_000, 90_000, 59.6 * 60_000, 135 * 60_000].map(hoursAndMinutes);
    expect(told.map(({ hours, minutes }) => [hours, minutes])).toEqual([
      [0, 1],
      [0, 1],
      [0, 2],
      [1, 0],
      [2, 15],
    ]);
  });
});
