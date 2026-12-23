import type { AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { Pack } from '@axe/domain/rules5e/arming';
import type { Use } from '@axe/domain/rules5e/blows';
import { gripOf } from '@axe/domain/rules5e/grips';
import { planToUse, readyHands } from '@axe/domain/rules5e/hands-to-cast';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { usesOf } from '@axe/domain/rules5e/uses';
import { knowing } from '@axe/testing/rules5e-adventurers';
import { armedHero, type ArmedHow, type Dueled, dueling } from '@axe/testing/rules5e-weapons';

const SPELLS = ['cure-wounds', 'bless', 'healing-word', 'revivify', 'fireball'].map((spell) => ({ spell, slot: 1 }));

/** Somebody that casts a few spells, with some weapons and a shield or none, and a foe beside it. */
function casting(role: AdventurerRole, edition: RulesEdition, weapons: Pack['weapons'], how: ArmedHow = {}): Dueled {
  return dueling(knowing(armedHero(role, edition, weapons, how), SPELLS, { 1: 4 }), edition);
}

function castingOf({ battle, me }: Dueled, spell: string): Use {
  const all = [...usesOf(battle, me, 'action'), ...usesOf(battle, me, 'bonus')];
  const found = all.find(({ cast }) => cast?.spell.id === spell);
  if (!found) throw new Error(`no ${spell} to cast`);
  return found;
}

const planOf = (at: Dueled, spell: string) => {
  const own = planToUse(at.battle, at.me, castingOf(at, spell));
  return own && [own.away, own.falls];
};

const MACE: Pack['weapons'] = [{ of: 'mace', count: 1 }];

describe('hands to cast a spell with', () => {
  it('are there as they are for one with a hand free', () => {
    const at = casting('cleric', '5.1', MACE);
    expect([planOf(at, 'cure-wounds'), planOf(at, 'bless')]).toEqual([
      [[], []],
      [[], []],
    ]);
  });

  it('are freed for gestures beside a shield, but not for a spell its holy symbol does for', () => {
    const at = casting('cleric', '5.1', MACE, { shield: true });
    expect(planOf(at, 'cure-wounds')).toEqual([['Mace'], []]);
    expect(planOf(at, 'bless')).toEqual([[], []]);
    expect(planOf(at, 'healing-word')).toEqual([[], []]);
  });

  it('are freed all the same where the component costs something, which no holy symbol stands in for', () => {
    expect(planOf(casting('cleric', '5.1', MACE, { shield: true }), 'revivify')).toEqual([['Mace'], []]);
  });

  it('are freed for the component of one with no symbol on its shield', () => {
    expect(planOf(casting('druid', '5.1', MACE, { shield: true }), 'bless')).toEqual([['Mace'], []]);
  });

  it('have a staff do for what a component does, for those the newer rules have cast by one', () => {
    const staff: Pack['weapons'] = [{ of: 'quarterstaff', count: 1 }];
    expect(planOf(casting('druid', '5.2.1', staff, { shield: true }), 'fireball')).toEqual([[], []]);
    expect(planOf(casting('druid', '5.2.1', MACE, { shield: true }), 'fireball')).toEqual([['Mace'], []]);
  });

  it('cannot be freed any more once the turn has gone to other things, by the newer rules', () => {
    const at = casting('cleric', '5.2.1', MACE, { shield: true });
    at.me.spent.handled = true;
    const use = castingOf(at, 'bless');
    expect(planToUse(at.battle, at.me, use)).not.toBeNull();
    expect(usesOf(at.battle, at.me, 'action').some(({ cast }) => cast?.spell.id === 'cure-wounds')).toBe(false);
  });

  it('put the weapon away as the spell is cast', () => {
    const at = casting('cleric', '5.1', MACE, { shield: true });
    expect(readyHands(at.battle, at.me, castingOf(at, 'cure-wounds'))).toEqual([
      { is: 'stow', who: 'me', name: 'Mace' },
    ]);
    expect(gripOf(at.battle, at.me)).toEqual([]);
  });

  it('are freed for gear thrown or used', () => {
    const at = casting('cleric', '5.1', MACE, { shield: true });
    at.battle.goods = { acid: 1 };
    const use = usesOf(at.battle, at.me, 'action').find(({ action }) => action.gear === 'acid');
    expect(use && planToUse(at.battle, at.me, use)).toMatchObject({ away: ['Mace'] });
  });

  it('take a wand in hand before it is used', () => {
    const wand = 'wand-of-magic-missiles';
    const at = dueling(withGear(armedHero('fighter', '5.1', MACE, { shield: true }), [wand]), '5.1');
    const use = usesOf(at.battle, at.me, 'action').find(({ action }) => action.name === wand);
    expect(use && planToUse(at.battle, at.me, use)).toMatchObject({ falls: ['Mace'], draws: [wand] });
  });
});
