import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { shoveLoose } from '@axe/domain/rules5e/loose-things';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { hearsSound, soundOf, soundsIn } from '@axe/domain/rules5e/sounds';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];
const cell = (col: number, row: number) => row * 20 + col;

interface Lies {
  readonly things?: readonly { id: string; kind: string; cells: number[] }[];
  readonly kegs?: readonly number[];
  readonly dropped?: readonly { name: string; at: number; on?: string }[];
}

/** A caster in the middle of an open floor with what lies about it, and a foe a long way off. */
function hall(edition: RulesEdition, { things = [], kegs = [], dropped = [] }: Lies = {}): Battle {
  const battle = battleOf(
    [
      ['me', casterOf({ thunderwave: 1, knock: 2, shatter: 2 }), 5, 10],
      ['foe', dummy({ hp: 90 }), 18, 10],
    ],
    { edition }
  );
  battle.floor = { things: () => things as never, doors: new Set(), natural: false, isKnown: () => true };
  battle.snares = kegs.map((from, nth) => ({ id: `keg-${nth}`, kind: 'keg', cells: [], from, tier: 0 }));
  battle.dropped = dropped.map((one) => ({ who: 'foe', ...one }));
  return battle;
}

/** Has the caster send out the wave to the east, and answers what came of it. */
function wave(battle: Battle, me: Fighter): Beat[] {
  const { key } = handUsesOf(battle, me).find(({ name }) => name === 'thunderwave')!;
  return doByHand(battle, me, { key, at: cell(6, 10) }, rolls())!;
}

const shoved = (beats: readonly Beat[]) => beats.flatMap((beat) => (beat.is === 'shoves' ? beat.things : []));

describe('what is loose in the way of a wave of thunder', () => {
  it.each(BOOKS)('is pushed ten feet from whoever sent it out, with the creatures that failed, by %s', (edition) => {
    const battle = hall(edition, {
      things: [
        { id: 'chest', kind: 'treasureChest', cells: [cell(7, 10)] },
        { id: 'altar', kind: 'altar', cells: [cell(7, 9)] },
        { id: 'far', kind: 'barrel', cells: [cell(12, 10)] },
      ],
      kegs: [cell(6, 11)],
      dropped: [
        { name: 'Club', at: cell(8, 10) },
        { name: 'Mace', at: cell(18, 10), on: 'foe' },
      ],
    });
    const beats = wave(battle, fighterIn(battle, 'me'));
    expect(shoved(beats)).toEqual([
      { id: 'chest', kind: 'treasureChest', from: cell(7, 10), to: cell(9, 10) },
      { id: 'keg-0', kind: 'keg', from: cell(6, 11), to: cell(8, 13) },
      { arm: 'Club', from: cell(8, 10), to: cell(10, 10) },
    ]);
    expect(battle.snares![0].from).toBe(cell(8, 13));
    expect(battle.dropped!.map(({ at }) => at)).toEqual([cell(10, 10), cell(18, 10)]);
  });

  it('stays where a wall, a creature or another thing is right behind it, and stops at the edge of a hole', () => {
    const battle = hall('5.2.1', {
      things: [
        { id: 'walled', kind: 'crate', cells: [cell(7, 9)] },
        { id: 'barred', kind: 'crate', cells: [cell(7, 11)] },
        { id: 'edge', kind: 'crate', cells: [cell(7, 10)] },
        { id: 'half', kind: 'coffin', cells: [cell(8, 10), cell(9, 10)] },
      ],
    });
    const cells = new Set([7, 8].flatMap((col) => [9, 10, 11].map((row) => cell(col, row))));
    battle.ground.cells[cell(8, 8)] = GROUND.solid;
    fighterIn(battle, 'foe').at = cell(8, 12);
    const by = fighterIn(battle, 'me');
    expect(shoveLoose(battle, by, cells, 10)).toEqual([]);
    const open = hall('5.2.1', { things: [{ id: 'edge', kind: 'crate', cells: [cell(7, 10)] }] });
    open.ground.cells[cell(9, 10)] = GROUND.gap;
    expect(shoveLoose(open, by, cells, 10)).toEqual([
      { id: 'edge', kind: 'crate', from: cell(7, 10), to: cell(8, 10) },
    ]);
  });
});

describe('a spell so loud that its words tell how far off it is heard', () => {
  it.each(BOOKS)('is heard within three hundred feet of where it is cast, by %s', (edition) => {
    const battle = hall(edition);
    const [boom] = soundsIn(wave(battle, fighterIn(battle, 'me')));
    expect(boom).toEqual({ at: cell(5, 10), feet: 300 });
    const foe = fighterIn(battle, 'foe');
    expect([hearsSound(battle, foe, boom), hearsSound(battle, foe, { ...boom, feet: 60 })]).toEqual([true, false]);
    foe.effects.push({ name: 'deafened', condition: 'deafened', from: 'me' });
    expect(hearsSound(battle, foe, boom)).toBe(false);
  });

  it.each(BOOKS)('is a knock at the thing it opens as well, and no sound at all in a silence, by %s', (edition) => {
    const battle = hall(edition);
    const me = fighterIn(battle, 'me');
    battle.ground.cells[cell(10, 10)] = GROUND.door | GROUND.opaque;
    battle.locks = [{ cells: [cell(10, 10)] }];
    const knock = handUsesOf(battle, me).find(({ name }) => name === 'knock')!;
    expect(soundsIn(doByHand(battle, me, { key: knock.key, at: cell(10, 10) }, rolls())!)).toEqual([
      { at: cell(10, 10), feet: 300 },
    ]);
    const hushed = hall(edition);
    hushed.standing.push({
      spell: 'silence',
      from: 'foe',
      level: 2,
      dc: 13,
      centre: cell(5, 10),
      cells: [cell(5, 10), cell(10, 10)],
    } as Battle['standing'][number]);
    hushed.locks = [{ cells: [cell(10, 10)] }];
    hushed.ground.cells[cell(10, 10)] = GROUND.door | GROUND.opaque;
    expect(soundOf(hushed, fighterIn(hushed, 'me'), hushed.spellOf('knock')!, cell(10, 10))).toEqual([]);
    expect(soundOf(hushed, fighterIn(hushed, 'me'), hushed.spellOf('knock')!, cell(12, 10))).toHaveLength(1);
  });

  it('is not one whose words tell of no distance', () => {
    const battle = hall('5.1');
    const me = fighterIn(battle, 'me');
    const { key } = handUsesOf(battle, me).find(({ name }) => name === 'shatter')!;
    expect(soundsIn(doByHand(battle, me, { key, at: cell(9, 10) }, rolls())!)).toEqual([]);
  });
});
