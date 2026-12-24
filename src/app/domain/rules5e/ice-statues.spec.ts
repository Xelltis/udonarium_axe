import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { raises, raiseUp } from '@axe/domain/rules5e/raising';
import { remainsAbout } from '@axe/domain/rules5e/remains';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];
const SPELL = 'cone-of-cold';
const HOUR = 600;

/** Has somebody breathe the cold over a foe in front of it, of so many hit points, and answers what came of it. */
function chill(
  edition: RulesEdition,
  foe: Partial<Creature>,
  { spell = SPELL, save = 1 }: { spell?: string; save?: number } = {}
): { battle: Battle; me: Fighter; foe: Fighter; beats: Beat[] } {
  const battle = battleOf(
    [
      ['me', casterOf({ [SPELL]: 5, 'lightning-bolt': 3, revivify: 3 }), 5, 5],
      ['foe', dummy(foe), 7, 5],
      ['foe-2', dummy({ hp: 500 }), 18, 18],
    ],
    { edition }
  );
  battle.purse = 1000;
  const me = fighterIn(battle, 'me');
  const { key } = handUsesOf(battle, me).find(({ name }) => name === spell)!;
  const beats = doByHand(battle, me, { key, at: 5 * 20 + 7 }, rolls([save, 20]))!;
  return { battle, me, foe: fighterIn(battle, 'foe'), beats };
}

const kinds = (beats: readonly Beat[]) => beats.map(({ is }) => is);

describe('one the cone of cold kills', () => {
  it.each(BOOKS)('is a statue of ice, whether it failed its save or made it, by %s', (edition) => {
    for (const save of [1, 20]) {
      const { foe, beats } = chill(edition, { hp: 5 }, { save });
      expect(kinds(beats).filter((is) => is === 'dead' || is === 'freezes')).toEqual(['dead', 'freezes']);
      expect(foe.statue).toBe(HOUR);
    }
  });

  it('is none where it lives through it, where it is gone as it dies, or where something else kills it', () => {
    expect(chill('5.2.1', { hp: 400 }).foe.statue).toBeUndefined();
    const other = chill('5.2.1', { hp: 5 }, { spell: 'lightning-bolt' });
    expect([other.foe.dead, other.foe.statue]).toEqual([true, undefined]);
  });

  it('thaws in an hour, told of, and is no body to make the dead of till then', () => {
    const { battle, foe } = chill('5.2.1', { hp: 5 });
    expect(remainsAbout(battle)).toEqual([]);
    expect(kinds(wearBetweenFights(battle, HOUR - 1, rolls()))).not.toContain('thaws');
    expect(foe.statue).toBe(1);
    expect(wearBetweenFights(battle, 1, rolls())).toContainEqual({ is: 'thaws', who: 'foe' });
    expect(foe.statue).toBeUndefined();
    expect(remainsAbout(battle).map(({ id }) => id)).toEqual(['foe']);
    expect(kinds(wearBetweenFights(battle, HOUR, rolls()))).not.toContain('thaws');
  });

  it('may be brought back to life, the ice going with that', () => {
    const { battle, me, foe } = chill('5.1', { hp: 5 });
    const revivify = battle.spellOf('revivify')!;
    expect(raises(battle, revivify, foe)).toBe(true);
    expect(raiseUp(battle, me, revivify, foe, rolls())[0]).toEqual({ is: 'thaws', who: 'foe' });
    expect([foe.statue, foe.dead]).toEqual([undefined, undefined]);
  });
});
