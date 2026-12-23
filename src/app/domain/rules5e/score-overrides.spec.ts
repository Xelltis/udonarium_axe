import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { castingOf } from '@axe/domain/rules5e/casting-numbers';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { armourOf, checkBonusOf, GONE, saveBonusOf, scoreOf } from '@axe/domain/rules5e/conditions';
import { moverOf } from '@axe/domain/rules5e/gait';
import { rollToHide } from '@axe/domain/rules5e/hiding';
import { restShort } from '@axe/domain/rules5e/resting';
import type { BoonGiven, CreatureTrait, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { disarm } from '@axe/domain/rules5e/snare-stops';
import type { Snare } from '@axe/domain/rules5e/snares';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { breakLoose, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

/** Has something on a fighter set some of its scores, as failing the save against feeblemind does. */
function scored(fighter: Fighter, scores: NonNullable<BoonGiven['scores']>): void {
  fighter.effects.push({ name: 'feeblemind', from: 'foe', boon: { scores } });
}

/** A fight of one alone, a creature like the dummy but for what is given. */
function alone(over: Parameters<typeof dummy>[0] = {}): { battle: Battle; a: Fighter } {
  const battle = battleOf([['a', dummy(over), 2, 2]]);
  return { battle, a: fighterIn(battle, 'a') };
}

describe('what something that sets a score does with it', () => {
  it('has the score set stand for the own one in saves and checks, skilled or not', () => {
    const { a } = alone({ scores: [10, 10, 10, 14, 10, 16], saves: [0, 0, 0, 4, 0, 5], skills: { arcana: 6 } });
    scored(a, { int: 1, cha: 1 });
    expect([scoreOf(a, 'int'), scoreOf(a, 'wis'), scoreOf(a, 'cha')]).toEqual([1, 10, 1]);
    expect([saveBonusOf(a, 'int'), saveBonusOf(a, 'wis'), saveBonusOf(a, 'cha')]).toEqual([-3, 0, -3]);
    expect([checkBonusOf(a, 'int'), checkBonusOf(a, 'int', 'arcana'), checkBonusOf(a, 'int', 'history')]).toEqual([
      -5, -1, -5,
    ]);
  });

  it('has the dexterity set count to armour that adds it, and to going unseen', () => {
    const { battle, a } = alone({ skills: { stealth: 5 } });
    a.effects.push({ name: 'mage-armor', from: 'a', boon: { acBase: 13 } });
    expect([armourOf(a), rollToHide(battle, a, rolls()).bonus]).toEqual([13, 5]);
    scored(a, { dex: 18 });
    expect([armourOf(a), rollToHide(battle, a, rolls()).bonus]).toEqual([17, 9]);
  });

  it('has the charisma set count to an aura of protection, as little as one', () => {
    const aura: CreatureTrait = {
      name: 'Aura',
      text: '',
      does: 'auraOfProtection',
      area: { shape: 'emanation', size: 10 },
    };
    const battle = battleOf([
      ['a', dummy({ scores: [10, 10, 10, 10, 10, 16], traits: [aura] }), 2, 2],
      ['b', dummy(), 3, 2],
    ]);
    const [a, b] = ['a', 'b'].map((id) => fighterIn(battle, id));
    const bonus = (): number => saveOddsOf(battle, b, 'wis', { name: 'x', by: undefined }).bonus;
    expect(bonus()).toBe(3);
    scored(a, { cha: 1 });
    expect(bonus()).toBe(1);
  });

  it('has the intelligence set make a creature as artless as one born so, and keep it from opening doors', () => {
    const { a } = alone({ scores: [10, 10, 10, 14, 10, 10] });
    expect([temperOf(a).cunning, moverOf(a).opens]).toEqual([0.6, true]);
    scored(a, { int: 1 });
    expect([temperOf(a).cunning, temperOf(a).nearest, moverOf(a).opens]).toEqual([0, 0.5, false]);
  });

  it('has the constitution set count to the hit dice of a rest and to what a survivor gets back', () => {
    const rested = (con?: number): number => {
      const { a } = alone({ hp: 40, hitDice: '1d8' });
      if (con !== undefined) scored(a, { con });
      a.hp = 10;
      restShort(a, rolls([4, 8]));
      return a.hp;
    };
    expect(rested(18) - rested()).toBe(4);
    const survivor: CreatureTrait = { name: 'Survivor', text: '', does: 'survivor' };
    const { battle, a } = alone({ hp: 40, traits: [survivor] });
    scored(a, { con: 18 });
    a.hp = 20;
    beginTurn(battle, a, rolls());
    expect(a.hp).toBe(29);
  });

  it('has the score a spell is cast with set count to what the caster adds', () => {
    const spells: SpellsAction = { kind: 'spells', name: 'Spellcasting', text: '', ability: 'cha', spells: [] };
    const { a } = alone({ scores: [10, 10, 10, 10, 10, 16], actions: [spells] });
    expect(castingOf(a, spells).plus).toBe(3);
    scored(a, { cha: 20 });
    expect(castingOf(a, spells).plus).toBe(5);
  });

  it('has the intelligence set count to the check to find the way back from where a spell keeps one', () => {
    const { battle, a } = alone({ scores: [10, 10, 10, 16, 10, 10] });
    a.gone = true;
    a.effects.push({ name: GONE, from: 'foe', wayOut: { name: 'maze', ability: 'int', dc: 20 } });
    const sought = (): number | undefined => {
      const beat = beginTurn(battle, a, rolls([1, 20])).find((one) => one.is === 'save');
      return beat?.is === 'save' ? beat.roll.bonus : undefined;
    };
    expect(sought()).toBe(3);
    scored(a, { int: 1 });
    expect(sought()).toBe(-5);
  });

  it('has the dexterity set count to a hand at a trap', () => {
    const tried = (dex?: number): number | undefined => {
      const traits = [{ name: 'Thieves’ Tools', text: '', does: 'thievesTools' as const }];
      const battle = battleOf([['a', dummy({ traits }), 2, 2]], { edition: '5.1' });
      const a = fighterIn(battle, 'a');
      if (dex !== undefined) scored(a, { dex });
      const snare: Snare = { id: 't', kind: 'net', cells: [20 * 2 + 3], tier: 0, known: true };
      battle.snares = [snare];
      const [beat] = disarm(battle, snare, a, rolls([1, 20]));
      return beat.is === 'disarm' ? beat.roll?.bonus : undefined;
    };
    expect([tried(), tried(18)]).toEqual([2, 6]);
  });

  it('has the dexterity set count to what armour that adds it is worth to put on', () => {
    const worthOf = (dex?: number): number => {
      const mage = dummy({
        actions: [
          {
            kind: 'spells',
            name: 'Spellcasting',
            text: '',
            dc: 13,
            bonus: 5,
            spells: [{ spell: 'mage-armor', slot: 1 }],
            slots: { 1: 2 },
          },
        ],
      });
      const battle = battleOf([
        ['a', mage, 2, 2],
        ['foe', dummy(), 8, 2],
      ]);
      const a = fighterIn(battle, 'a');
      if (dex !== undefined) scored(a, { dex });
      const use = usesOf(battle, a, 'action').find((one) => one.cast?.spell.id === 'mage-armor')!;
      return bestAim(battle, a, use, temperOf(a)).worth;
    };
    expect(worthOf(18)).toBeGreaterThan(worthOf() + 5);
  });

  it('has the strength or dexterity set count to breaking loose', () => {
    const { battle, a } = alone();
    a.effects.push({ name: 'web', from: 'foe', condition: 'restrained', escape: 12 });
    const loose = (): number | undefined => {
      const beat = breakLoose(battle, a, rolls([1, 20])).find((one) => one.is === 'save');
      return beat?.is === 'save' ? beat.roll.bonus : undefined;
    };
    expect(loose()).toBe(0);
    scored(a, { str: 20 });
    expect(loose()).toBe(5);
  });
});
