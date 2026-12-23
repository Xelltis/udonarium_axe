import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { mostAttunedOf } from '@axe/domain/rules5e/device-lore';
import { gearRefusal, withGear } from '@axe/domain/rules5e/magic-items';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { facing, handDoes, heroOf, offered } from '@axe/testing/rules5e-adventurers';
import { rolls } from '@axe/testing/rules5e-fights';

const at = (col: number, row: number): number => row * 20 + col;
const is = (beats: readonly Beat[], kind: Beat['is']) => beats.filter((beat) => beat.is === kind);

/** A rogue of a level with something on, facing a foe with something in the pouch of its side. */
function devising(
  edition: RulesEdition,
  level: number,
  worn: string[] = [],
  pouch: Record<string, number> = {}
): { battle: Battle; me: Fighter; foe: Fighter } {
  const { battle, me, foe } = facing(withGear(heroOf('rogue', level, edition), worn, edition), edition, { hp: 300 });
  battle.pouch = pouch;
  return { battle, me, foe };
}

describe('how many things somebody is attuned to', () => {
  const FOUR = ['ring-of-protection', 'cloak-of-protection', 'stone-of-good-luck', 'winged-boots'];

  it('is three, and four for a rogue that knows how they work by the newer rules', () => {
    const [newer, older, early] = [heroOf('rogue', 13), heroOf('rogue', 13, '5.1'), heroOf('rogue', 12)];
    expect([mostAttunedOf(newer, '5.2.1'), mostAttunedOf(older, '5.1'), mostAttunedOf(early, '5.2.1')]).toEqual([
      4, 3, 3,
    ]);
    const [last, ...worn] = FOUR;
    expect(gearRefusal(newer, worn, last, '5.2.1')).toBeNull();
    expect(gearRefusal(older, worn, last, '5.1')).toBe('attuned');
    expect(gearRefusal(early, worn, last, '5.2.1')).toBe('attuned');
  });
});

describe('what is made for the callings of others', () => {
  it('is put on by a rogue that knows how it works by the older rules, and not by the newer', () => {
    const mayWear = (edition: RulesEdition, level: number): (string | null)[] =>
      ['staff-of-fire', 'wand-of-fireballs', 'robe-of-the-archmagi', 'staff-of-the-python'].map((id) =>
        gearRefusal(heroOf('rogue', level, edition), [], id, edition)
      );
    expect(mayWear('5.1', 13)).toEqual([null, null, null, null]);
    expect(mayWear('5.1', 12)).toEqual(['unsuited', 'unsuited', 'unsuited', 'unsuited']);
    expect(mayWear('5.2.1', 13)).toEqual(['unsuited', 'unsuited', 'unsuited', null]);
  });
});

describe('a scroll read by a rogue that knows how magic items work', () => {
  const read = (edition: RulesEdition, spell: string, level: number, ...faces: [number, number][]) => {
    const id = `spell-scroll/${spell}`;
    const { battle, me, foe } = devising(edition, level, [], { [id]: 1 });
    if (offered(battle, me, id).length < 1) return null;
    const order = { targets: ['foe'], at: foe.at };
    const beats = handDoes(battle, me, id, order, rolls(...faces), ({ as }) => as === 'action');
    return { beats, left: battle.pouch, me };
  };

  it('is one of any calling at all, from level 13', () => {
    expect(read('5.2.1', 'fire-bolt', 12)).toBeNull();
    expect(read('5.1', 'fire-bolt', 12)).toBeNull();
    expect(read('5.2.1', 'fire-bolt', 13)).not.toBeNull();
    expect(read('5.1', 'fire-bolt', 13)).not.toBeNull();
  });

  it('comes off without fail at the first level or none by the newer rules', () => {
    const done = read('5.2.1', 'magic-missile', 13)!;
    expect(is(done.beats, 'save')).toEqual([]);
    expect(is(done.beats, 'hurt').length).toBeGreaterThan(0);
  });

  it('takes a check of arcana by the newer rules above that, and falls apart where it fails', () => {
    const failed = read('5.2.1', 'fireball', 13, [1, 20])!;
    expect(is(failed.beats, 'save')).toMatchObject([{ who: 'me', ability: 'int', dc: 13, made: false }]);
    expect([is(failed.beats, 'hurt'), failed.left]).toEqual([[], {}]);
    const made = read('5.2.1', 'fireball', 13, [20, 20])!;
    expect(is(made.beats, 'save')[0]).toMatchObject({ who: 'me', dc: 13, made: true });
    expect(is(made.beats, 'hurt').length).toBeGreaterThan(0);
  });

  it('takes a check that nothing is added to by the older, casting no spells of its own', () => {
    const { beats } = read('5.1', 'fireball', 13, [12, 20])!;
    expect(is(beats, 'save')[0]).toMatchObject({ who: 'me', dc: 13, made: false, roll: { bonus: 0, total: 12 } });
  });
});

describe('the charges of a thing', () => {
  const missiles = (level: number, edition: RulesEdition, face: number) => {
    const { battle, me } = devising(edition, level, ['wand-of-magic-missiles']);
    const order = { targets: ['foe'] };
    const beats = handDoes(battle, me, 'magic-missile', order, rolls([face, 6]), ({ as }) => as === 'action');
    return { spares: is(beats, 'spares'), used: me.used['wand-of-magic-missiles'] };
  };

  it('stay in it on a six for one that knows how magic items work, by the newer rules', () => {
    expect(missiles(13, '5.2.1', 6)).toEqual({
      spares: [{ is: 'spares', who: 'me', name: 'wand-of-magic-missiles', face: 6, isSpared: true }],
      used: 0,
    });
    expect(missiles(13, '5.2.1', 5)).toMatchObject({ spares: [{ face: 5, isSpared: false }], used: 1 });
  });

  it('go out of it for anybody else, no die thrown', () => {
    expect(missiles(12, '5.2.1', 6)).toEqual({ spares: [], used: 1 });
    expect(missiles(13, '5.1', 6)).toEqual({ spares: [], used: 1 });
  });

  it('are rolled for by nobody where a thing is done only so often a day and has none', () => {
    const { battle, me } = devising('5.2.1', 13, ['cape-of-the-mountebank']);
    const beats = handDoes(battle, me, 'dimension-door', { at: at(12, 12) }, rolls(), ({ as }) => as === 'action');
    expect(is(beats, 'spares')).toEqual([]);
    expect(me.used['cape-of-the-mountebank']).toBe(1);
  });
});

describe('a thing worn that takes an action', () => {
  const ways = (edition: RulesEdition, level: number): string[][] => {
    const { battle, me } = devising(edition, level, ['wand-of-magic-missiles', 'rope-of-entanglement']);
    return ['magic-missile', 'rope-of-entanglement'].map((name) => [
      ...new Set(offered(battle, me, name).map(({ as }) => as)),
    ]);
  };

  it('is used with the bonus action by one fast of hand, by the newer rules', () => {
    expect(ways('5.2.1', 3)).toEqual([
      ['action', 'bonus'],
      ['action', 'bonus'],
    ]);
    expect(ways('5.2.1', 2)).toEqual([['action'], ['action']]);
    expect(ways('5.1', 3)).toEqual([['action'], ['action']]);
    const { battle, me, foe } = devising('5.2.1', 3, ['pipes-of-haunting']);
    handDoes(battle, me, 'pipes-of-haunting', {}, rolls([1, 20]), ({ as }) => as === 'bonus');
    expect([me.spent.bonus, me.spent.action]).toEqual([true, undefined]);
    expect(foe.effects).toMatchObject([{ condition: 'frightened' }]);
  });
});
