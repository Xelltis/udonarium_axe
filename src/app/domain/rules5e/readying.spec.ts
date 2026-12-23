import type { Readied } from '@axe/domain/rules5e/battle';
import { cureChangesOf, readyAsBefore, readyForGood, readyInstead, withReadied } from '@axe/domain/rules5e/readying';
import type { Creature, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { battleOf, dummy, fighterIn, rulesShelf } from '@axe/testing/rules5e-fights';

const CURSE: Readied = { spell: { spell: 'remove-curse', slot: 3 }, instead: { spell: 'bless', slot: 1 } };
const POISON: Readied = { spell: { spell: 'lesser-restoration', slot: 2 }, instead: { spell: 'bane', slot: 1 } };

const caster = (spells: readonly string[], more: Partial<SpellsAction['readies'] & object> = {}): Creature =>
  dummy({
    actions: [
      {
        kind: 'spells',
        name: 'Spellcasting',
        text: '',
        spells: spells.map((spell) => ({ spell, slot: 1 })),
        slots: { 1: 1, 2: 1, 3: 1 },
        readies: { cures: ['remove-curse', 'lesser-restoration'], spares: ['bless', 'bane'], ...more },
      },
    ],
  });
const spellsOf = ({ actions = [] }: Creature): string[] =>
  actions.flatMap((one) => (one.kind === 'spells' ? one.spells.map(({ spell }) => spell) : []));
const fighter = (creature: Creature) => fighterIn(battleOf([['me', creature, 0, 0]], { edition: '5.1' }), 'me');

describe('a spell readied in place of another', () => {
  it('stands where the other stood, but where the one is there already or the other is not', () => {
    expect(spellsOf(withReadied(caster(['bane', 'bless']), [CURSE]))).toEqual(['bane', 'remove-curse']);
    expect(spellsOf(withReadied(caster(['remove-curse', 'bless']), [CURSE]))).toEqual(['remove-curse', 'bless']);
    expect(spellsOf(withReadied(caster(['bane']), [CURSE]))).toEqual(['bane']);
    const shape = dummy();
    expect(withReadied(shape, [CURSE])).toBe(shape);
  });

  it('is given back for what it stood in place of, the last first, in another shape too', () => {
    const me = fighter(caster(['bless', 'bane']));
    readyInstead(me, CURSE);
    readyInstead(me, POISON);
    expect(spellsOf(me.creature)).toEqual(['remove-curse', 'lesser-restoration']);
    readyAsBefore(me, 1);
    expect([spellsOf(me.creature), me.readied]).toEqual([['remove-curse', 'bane'], [CURSE]]);
    const own = me.creature;
    Object.assign(me, { creature: dummy(), unshaped: own });
    readyAsBefore(me);
    expect([spellsOf(me.unshaped!), me.readied]).toEqual([['bless', 'bane'], undefined]);
  });

  it('is offered once, for the first it can best do without that it has not given up', () => {
    const { spellOf } = rulesShelf('5.1');
    const offers = (me: ReturnType<typeof fighter>) =>
      cureChangesOf({ spellOf }, me).map(({ spell, instead }) => [spell.spell, spell.slot, instead.spell]);
    const me = fighter(caster(['bane', 'bless']));
    expect(offers(me)).toEqual([
      ['remove-curse', 3, 'bless'],
      ['lesser-restoration', 2, 'bless'],
    ]);
    readyInstead(me, CURSE);
    expect(offers(me)).toEqual([['lesser-restoration', 2, 'bane']]);
    const once = fighter(caster(['bane', 'bless'], { most: 1 }));
    readyInstead(once, CURSE);
    expect(offers(once)).toEqual([]);
  });

  it('stays in place of the other over a long rest where that was changed for good, till it is changed back', () => {
    const me = fighter(caster(['bless', 'bane']));
    readyForGood(me, 'bless', { spell: 'aid', slot: 2 });
    readyInstead(me, POISON);
    readyAsBefore(me);
    expect(spellsOf(me.creature)).toEqual(['aid', 'bane']);
    readyForGood(me, 'aid', { spell: 'command', slot: 1 });
    expect(me.readied).toMatchObject([{ spell: { spell: 'command' }, instead: { spell: 'bless' }, stays: true }]);
    expect(spellsOf(withReadied(caster(['bless', 'bane']), me.readied))).toEqual(['command', 'bane']);
    readyForGood(me, 'command', { spell: 'bless', slot: 1 });
    expect([spellsOf(me.creature), me.readied]).toEqual([['bless', 'bane'], undefined]);
  });

  it('takes the place of one that itself was readied in place of a third, whichever is told first', () => {
    const me = fighter(caster(['bless', 'bane']));
    readyForGood(me, 'bless', { spell: 'aid', slot: 2 });
    readyForGood(me, 'bane', { spell: 'bless', slot: 1 });
    expect(spellsOf(me.creature)).toEqual(['aid', 'bless']);
    for (const told of [me.readied!, [...me.readied!].reverse()]) {
      expect(spellsOf(withReadied(caster(['bless', 'bane']), told))).toEqual(['aid', 'bless']);
    }
  });
});
