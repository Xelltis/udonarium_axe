import { type Battle, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { isEthereal } from '@axe/domain/rules5e/battle-ground';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { dismiss, dismissable, mayDismiss } from '@axe/domain/rules5e/dismissing';
import { doByHand, HAND_DISMISS, handUsesOf } from '@axe/domain/rules5e/hand';
import { bring } from '@axe/domain/rules5e/harm';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const HARDY = { hp: 500 };

/** One who casts a spell on itself, or on whom it is told to, with its turn begun anew after. */
function having(edition: RulesEdition, spell: string, slot: number, aim: object = { targets: ['me'] }): Battle {
  const battle = battleOf(
    [
      ['me', casterOf({ [spell]: slot }, HARDY), 5, 5],
      ['friend', dummy(HARDY), 6, 5],
      ['foe', dummy(HARDY), 9, 5],
    ],
    { edition }
  );
  const me = fighterIn(battle, 'me');
  const use = usesOf(battle, me, 'action').find(({ cast }) => cast?.spell.id === spell);
  if (!use) throw new Error(`no ${spell}`);
  perform(battle, me, use, aim, rolls());
  me.spent = freshTurn();
  return battle;
}

const named = (battle: Battle, who: Fighter): string[] => dismissable(battle, who).map(({ spell }) => spell);

describe('a spell its caster puts an end to', () => {
  it('is any that lasts some time by the newer rules, and takes nothing', () => {
    const battle = having('5.2.1', 'false-life', 1);
    const me = fighterIn(battle, 'me');
    expect(named(battle, me)).toEqual([]);

    const armoured = having('5.2.1', 'mage-armor', 1);
    const other = fighterIn(armoured, 'me');
    other.spent.action = true;
    expect(dismissable(armoured, other)).toEqual([{ spell: 'mage-armor', takes: 'nothing' }]);

    const beats = dismiss(armoured, other, 'mage-armor', rolls());

    expect(beats?.[0]).toEqual({ is: 'dismisses', who: 'me', spell: 'mage-armor' });
    expect(other.effects).toEqual([]);
  });

  it('is only one that says so by the older, and takes the action', () => {
    const battle = having('5.1', 'mage-armor', 1);
    const me = fighterIn(battle, 'me');
    expect(dismissable(battle, me)).toEqual([{ spell: 'mage-armor', takes: 'action' }]);

    dismiss(battle, me, 'mage-armor', rolls());

    expect(me.effects).toEqual([]);
    expect(me.spent.action).toBe(true);

    expect(named(having('5.1', 'freedom-of-movement', 4), me)).toEqual([]);
  });

  it('is left as it is by one whose action is spent, where it takes that', () => {
    const battle = having('5.1', 'mage-armor', 1);
    const me = fighterIn(battle, 'me');
    me.spent.action = true;
    const [one] = dismissable(battle, me);

    expect(mayDismiss(me, one)).toBe(false);
    expect(dismiss(battle, me, 'mage-armor', rolls())).toEqual([]);
    expect(me.effects).toHaveLength(1);
  });

  it('is left as it is by one who is incapacitated, and by anybody else', () => {
    const battle = having('5.2.1', 'mage-armor', 1);
    const [me, friend] = ['me', 'friend'].map((id) => fighterIn(battle, id));

    expect(named(battle, friend)).toEqual([]);
    bring(battle, me, { is: 'incapacitated' }, { name: 'x', by: 'foe' });
    expect(named(battle, me)).toEqual([]);
  });

  it('ends on whomever it lies, and nothing else of theirs', () => {
    const battle = having('5.2.1', 'mage-armor', 1, { targets: ['friend'] });
    const [me, friend] = ['me', 'friend'].map((id) => fighterIn(battle, id));
    friend.effects.push({ name: 'mage-armor', from: 'foe', boon: { acBase: 13 } });
    expect(friend.effects).toHaveLength(2);

    dismiss(battle, me, 'mage-armor', rolls());

    expect(friend.effects.map(({ from }) => from)).toEqual(['foe']);
  });

  it('is not the one concentrated on, which is let go of by itself', () => {
    const battle = having('5.2.1', 'hold-person', 2, { targets: ['foe'] });
    const me = fighterIn(battle, 'me');
    expect(me.holding).toBe('hold-person');

    expect(named(battle, me)).toEqual([]);
  });

  it('is not what a spell did for good, or goes on in its own time', () => {
    const battle = having('5.2.1', 'mage-armor', 1);
    const [me, foe] = ['me', 'foe'].map((id) => fighterIn(battle, id));
    me.effects = [];
    foe.effects.push(
      { name: 'blindness-deafness', from: 'me', condition: 'prone' },
      { name: 'blindness-deafness', from: 'me', condition: 'blinded', until: 'minute' }
    );

    expect(named(battle, me)).toEqual([]);
    expect(dismiss(battle, me, 'blindness-deafness', rolls())).toEqual([]);
    expect(hasCondition(foe, 'blinded')).toBe(true);
  });

  it.each([
    ['5.1', true],
    ['5.2.1', undefined],
  ] as const)('brings one back from the ethereal plane by the rules of %s', (edition, action) => {
    const battle = having(edition, 'etherealness', 7);
    const me = fighterIn(battle, 'me');
    expect(isEthereal(me)).toBe(true);

    dismiss(battle, me, 'etherealness', rolls());

    expect(isEthereal(me)).toBe(false);
    expect(me.spent.action || undefined).toBe(action);
  });

  it('is not what lasts in its own time by a boon, nor what is no spell though it is laid as one', () => {
    const battle = having('5.2.1', 'mage-armor', 1);
    const me = fighterIn(battle, 'me');
    me.effects = [{ name: 'mage-armor', from: 'me', boon: { acBase: 13 }, until: 'hour' }];
    expect(named(battle, me)).toEqual([]);
    me.effects = [{ name: 'mage-armor', from: 'me', boon: { acBase: 13 } }];
    expect(named(battle, me)).toEqual(['mage-armor']);
    const { spellOf } = battle;
    battle.spellOf = (id) => ({ ...spellOf(id)!, notSpell: true });
    expect(named(battle, me)).toEqual([]);
  });

  it('may be one laid aside for the time being where all magic is stilled', () => {
    const battle = having('5.2.1', 'mage-armor', 1);
    battle.aside = [
      { spell: 'fog-cloud', from: 'me', cells: [1], centre: 1, level: 1, dc: 1, bonus: 0, plus: 0, turns: 100 },
    ];
    expect(named(battle, fighterIn(battle, 'me'))).toEqual(['fog-cloud', 'mage-armor']);
  });

  it('is left as it is by one whose action is bound to something else, or kept from it, where it takes that', () => {
    const battle = having('5.1', 'mage-armor', 1);
    const me = fighterIn(battle, 'me');
    const armoured = { spell: 'mage-armor', takes: 'action' as const };
    expect(mayDismiss(me, armoured)).toBe(true);
    me.spent.pledged = true;
    expect(mayDismiss(me, armoured)).toBe(false);
    expect(dismiss(battle, me, 'mage-armor', rolls())).toEqual([]);
    me.spent = freshTurn();
    me.effects.push({ name: 'turned', from: 'foe', boon: { oneOf: 'moveOnly' } });
    expect(mayDismiss(me, armoured)).toBe(false);
    expect(mayDismiss(me, { ...armoured, takes: 'nothing' })).toBe(true);
  });

  it('is among what one does by hand', () => {
    const battle = having('5.1', 'mage-armor', 1);
    const me = fighterIn(battle, 'me');
    battle.turn = 'me';
    const key = `${HAND_DISMISS}/mage-armor`;
    expect(handUsesOf(battle, me).map((one) => one.key)).toContain(key);

    const beats = doByHand(battle, me, { key }, rolls());

    expect(beats?.[0]).toEqual({ is: 'dismisses', who: 'me', spell: 'mage-armor' });
    expect(handUsesOf(battle, me).map((one) => one.key)).not.toContain(key);
  });
});
