import { type Battle, type Beat, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { takesHoldOf } from '@axe/domain/rules5e/blows';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { LOSES_TURN, stopHolding } from '@axe/domain/rules5e/conditions';
import type { CreatureType } from '@axe/domain/rules5e/creature-types';
import { bring, hurt } from '@axe/domain/rules5e/harm';
import type { RulesEdition, SaveAction } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { ONE, TWENTY, under, useOf } from '@axe/testing/rules5e-met';

const HUMANOID = { type: 'humanoid' as CreatureType, hp: 100 };
const EDITIONS: RulesEdition[] = ['5.1', '5.2.1'];
/** Where one stands who has the harpy ten cells off, along one row. */
const FAR = 10 * 20 + 2;

/** A harpy that sings to one ten cells off, who fails to resist it, and a beast that hears it too. */
function singing(edition: RulesEdition, other = dummy({ actions: [] }), row = 5) {
  const battle = battleOf(
    [
      ['foe', rulesShelf(edition).monster('harpy'), 12, 10],
      ['foe2', other, 2, row],
      ['a', dummy(HUMANOID), 2, 10],
      ['b', dummy({ ...HUMANOID, type: 'beast' }), 0, 0],
    ],
    { edition }
  );
  const [foe, foe2, a, b] = ['foe', 'foe2', 'a', 'b'].map((id) => fighterIn(battle, id));
  foe2.creature = { ...foe2.creature, type: 'beast' };
  battle.turn = 'foe';
  const song = useOf({ battle, foe, a, friend: b }, 'Luring Song')!;
  perform(battle, foe, song, { at: foe.at }, rolls(ONE));
  return { battle, foe, foe2, a, b, song };
}

const beatsOf = <K extends Beat['is']>(beats: Beat[], is: K) =>
  beats.filter((beat): beat is Extract<Beat, { is: K }> => beat.is === is);

const lieHarmAt = (battle: Battle, col: number): void => {
  battle.rouses = (_: Fighter, cell: number) => cell % 20 === col;
};

describe.each(EDITIONS)('the song of a harpy, by the rules of %s', (edition) => {
  it('charms the humanoids that hear it, who can do nothing for it', () => {
    const { a, b, foe2 } = singing(edition);
    expect([under(a), under(b), under(foe2)]).toEqual([['charmed', 'incapacitated'], [], []]);
  });

  it('draws one it charms to the harpy on its turn, till it is beside it', () => {
    const { battle, a, foe } = singing(edition);
    const beats = beginTurn(battle, a, rolls());
    expect(beatsOf(beats, 'drawn')).toEqual([{ is: 'drawn', who: 'a', from: 'foe', name: 'Luring Song' }]);
    expect(a.at).toBe(FAR + 6);
    beginTurn(battle, a, rolls());
    expect(feetBetween(battle.ground.grid, a, foe)).toBe(5);
    const { at } = a;
    expect(beatsOf(beginTurn(battle, a, rolls()), 'drawn')).toEqual([]);
    expect(a.at).toBe(at);
  });

  it('has one save again before it goes into harm, which stops it there', () => {
    const { battle, a } = singing(edition);
    lieHarmAt(battle, 5);
    const beats = beginTurn(battle, a, rolls(TWENTY));
    expect(beatsOf(beats, 'save')).toMatchObject([{ who: 'a', name: 'Luring Song', dc: 11, made: true }]);
    expect([a.at, under(a)]).toEqual([FAR + 2, []]);
  });

  it('has one go into harm that fails that save', () => {
    const { battle, a } = singing(edition);
    battle.rouses = (_, cell) => cell % 20 === 5 || cell % 20 === 6;
    const beats = beginTurn(battle, a, rolls(ONE));
    expect([beatsOf(beats, 'save').length, a.at, under(a)]).toEqual([1, FAR + 6, ['charmed', 'incapacitated']]);
  });

  it('draws nobody that is down before it goes', () => {
    const { battle, a } = singing(edition);
    a.hp = 1;
    a.effects.push({ name: 'x', from: 'foe', later: [{ dice: '2d4', type: 'acid' }], until: 'targetStart' });
    const beats = beginTurn(battle, a, rolls());
    expect([beatsOf(beats, 'down').length, beatsOf(beats, 'drawn')]).toEqual([1, []]);
  });

  it('lets go of one that saves as somebody else hurts it, which stops where it is', () => {
    const claw = { kind: 'attack', name: 'Claw', text: '', to: 'melee', bonus: 5, reach: 5 } as const;
    const struck = { ...claw, hit: { damage: [{ dice: '1d4', type: 'slashing' as const }] } };
    const { battle, a } = singing(edition, dummy({ actions: [struck] }), 9);
    const beats = beginTurn(battle, a, rolls([15, 20], [1, 4], TWENTY));
    expect(beatsOf(beats, 'hurt')).toMatchObject([{ who: 'a', by: 'foe2' }]);
    expect(under(a)).toEqual([]);
    expect(a.at).toBeLessThan(FAR + 6);
  });

  it('is not shaken off as the harpy itself hurts one', () => {
    const { battle, a } = singing(edition);
    const beats = hurt(battle, a, [{ type: 'slashing', amount: 1 }], { by: 'foe', name: 'Claws' }, rolls(TWENTY));
    expect([beatsOf(beats, 'save'), under(a)]).toEqual([[], ['charmed', 'incapacitated']]);
    hurt(battle, a, [{ type: 'slashing', amount: 1 }], { by: 'b', name: 'x' }, rolls(TWENTY));
    expect(under(a)).toEqual([]);
  });

  it('is shaken off by a save at the end of a turn, and is nothing to one under that of another', () => {
    const { battle, a, foe, foe2, song } = singing(edition);
    const action = song.action as SaveAction;
    expect([takesHoldOf(battle, foe2, a, action), takesHoldOf(battle, foe, a, action)]).toEqual([false, false]);
    battle.turn = 'a';
    endTurn(battle, a, rolls(TWENTY));
    expect([under(a), takesHoldOf(battle, foe2, a, action)]).toEqual([[], true]);
    expect(takesHoldOf(battle, foe, a, action)).toBe(edition !== '5.1');
  });
});

describe('what keeps the song of a harpy going', () => {
  it('is its bonus action on each of its turns, by the older rules', () => {
    const { battle, foe, a } = singing('5.1');
    const beats = beginTurn(battle, foe, rolls());
    expect(beatsOf(beats, 'use')).toEqual([
      { is: 'use', who: 'foe', name: 'Luring Song', as: 'bonus', targets: ['a'] },
    ]);
    expect([foe.spent.bonus, under(a)]).toEqual([true, ['charmed', 'incapacitated']]);
  });

  it('is over where it has no bonus action left to it', () => {
    const { battle, foe, a } = singing('5.1');
    foe.effects = [{ name: LOSES_TURN, from: 'a', until: 'targetEnd' }];
    beginTurn(battle, foe, rolls());
    expect(under(a)).toEqual([]);
  });

  it('is over where it can do nothing on its turn', () => {
    const { battle, foe, a } = singing('5.1');
    foe.effects = [{ name: 'x', from: 'a', condition: 'incapacitated' }];
    beginTurn(battle, foe, rolls());
    expect(under(a)).toEqual([]);
  });

  it('draws nobody once the harpy is on another plane', () => {
    const { battle, foe, a } = singing('5.1');
    foe.gone = true;
    expect(beatsOf(beginTurn(battle, a, rolls()), 'drawn')).toEqual([]);
  });

  it('takes nothing of it where nobody is under it', () => {
    const { battle, foe, a } = singing('5.1');
    a.effects = [];
    expect([beatsOf(beginTurn(battle, foe, rolls()), 'use'), foe.spent.bonus]).toEqual([[], undefined]);
  });

  it('is over as the harpy is incapacitated, by the older rules', () => {
    const { battle, foe, a } = singing('5.1');
    bring(battle, foe, { is: 'stunned' }, { name: 'x', by: 'a' });
    expect(under(a)).toEqual([]);
  });

  it('is its concentration, by the newer rules, which it does not give up for another', () => {
    const { battle, foe, a, song } = singing('5.2.1');
    expect(foe.holding).toBe('Luring Song');
    expect(beatsOf(beginTurn(battle, foe, rolls()), 'use')).toEqual([]);
    a.effects = [];
    expect(bestAim(battle, foe, song, temperOf(foe)).worth).toBe(0);
    foe.holding = undefined;
    expect(bestAim(battle, foe, song, temperOf(foe)).worth).toBeGreaterThan(0);
  });

  it('ends what the harpy held on to before, by the newer rules', () => {
    const { battle, foe, a, b } = singing('5.2.1');
    foe.holding = 'x';
    foe.spent = freshTurn();
    b.effects.push({ name: 'x', from: 'foe', condition: 'prone', held: true });
    perform(battle, foe, useOf({ battle, foe, a, friend: b }, 'Luring Song')!, { at: foe.at }, rolls(ONE));
    expect([foe.holding, under(b)]).toEqual(['Luring Song', []]);
  });

  it('is over as that concentration is, by the newer rules', () => {
    const { battle, foe, a } = singing('5.2.1');
    stopHolding(battle, foe);
    expect(under(a)).toEqual([]);
  });
});
