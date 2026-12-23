import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { asideUsesOf } from '@axe/domain/rules5e/casting-aside';
import { bestPlan, temperOf } from '@axe/domain/rules5e/choose';
import { doByHand, type HandUse, handUsesOf } from '@axe/domain/rules5e/hand';
import { RULES_EDITIONS, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { seedKnowing } from '@axe/testing/wall-casters';

/** A wizard that has a wish at hand, beside a friend and some way off a foe. */
function wisher(edition: RulesEdition, over: { hp?: number } = {}): { battle: Battle; me: Fighter; pal: Fighter } {
  const { spells } = rulesShelf(edition);
  const seed = seedKnowing('wish', 'wizard', 17, edition);
  const battle = battleOf(
    [
      ['me', adventurerOf('wizard', 17, edition, { seed, spells }), 5, 5],
      ['pal', dummy({ hp: 100 }), 6, 5],
      ['foe', dummy({ hp: 300 }), 12, 5],
    ],
    { edition }
  );
  const pal = fighterIn(battle, 'pal');
  pal.hp = over.hp ?? pal.hp;
  battle.turn = 'me';
  return { battle, me: fighterIn(battle, 'me'), pal };
}

const wished = (battle: Battle, me: Fighter) => handUsesOf(battle, me).filter(({ from }) => from === 'Wish');

describe('a wish', () => {
  it.each(RULES_EDITIONS)(
    'stands in for any spell of level 8 or lower but a reaction by the rules of %s',
    (edition) => {
      const { battle, me } = wisher(edition);
      const names = new Set(wished(battle, me).map(({ name }) => name));
      for (const spell of ['heal', 'fireball', 'flame-strike', 'power-word-stun']) expect([...names]).toContain(spell);
      for (const spell of ['wish', 'mass-heal', 'meteor-swarm', 'shield', 'feather-fall', 'counterspell'])
        expect([...names]).not.toContain(spell);
    }
  );

  it.each(RULES_EDITIONS)(
    'casts it as its one action out of the slot of the ninth level by the rules of %s',
    (edition) => {
      const { battle, me, pal } = wisher(edition, { hp: 10 });
      const use = wished(battle, me).find(({ name }) => name === 'heal')!;
      expect(use).toMatchObject({ as: 'action', isReady: true });
      doByHand(battle, me, { key: use.key, targets: ['pal'] }, rolls());
      expect([pal.hp, me.used['slot:9'], me.spent.action, me.spent.slot]).toEqual([80, 1, true, true]);
      beginTurn(battle, me, rolls());
      expect(wished(battle, me).some(({ isReady }) => isReady)).toBe(false);
    }
  );

  it('takes no more than one slot in a turn with whatever else was cast from one by the newer rules', () => {
    const { battle, me } = wisher('5.2.1');
    me.spent.slot = true;
    expect(wished(battle, me).some(({ isReady }) => isReady)).toBe(false);
  });

  it('needs nothing but its words: a hand not free is no matter, and a silenced one casts none', () => {
    const { battle, me } = wisher('5.2.1');
    const { spellOf } = rulesShelf('5.2.1');
    const own = handUsesOf(battle, me).find((use) => use.from !== 'Wish' && use.isReady && spellOf(use.name)?.somatic)!;
    const isReady = ({ name, from }: Pick<HandUse, 'name' | 'from'> = { name: 'heal', from: 'Wish' }) =>
      handUsesOf(battle, me).some((use) => use.name === name && use.from === from && use.isReady);
    for (const id of ['pal', 'foe'])
      fighterIn(battle, id).effects.push({ name: 'Grapple', from: 'me', condition: 'grappled', escape: 15 });
    expect([isReady(own), isReady()]).toEqual([false, true]);
    me.effects.push({ name: 'x', from: 'foe', boon: { noSpells: 'verbal' } });
    expect(isReady()).toBe(false);
  });

  it('is there with no fight on too, for what takes hours otherwise', () => {
    const { battle, me } = wisher('5.2.1');
    battle.turn = '';
    const use = asideUsesOf(battle, me).find(({ name, from }) => name === 'heroes-feast' && from === 'Wish');
    expect(use?.isReady).toBe(true);
  });

  it('is thought of by one left to itself for a friend brought down, and not otherwise', () => {
    const chosen = (hp: number) => {
      const { battle, me } = wisher('5.2.1', { hp });
      const plan = bestPlan(battle, me, 'action', 30, temperOf(me));
      return plan?.use.action.name;
    };
    expect(chosen(100)).not.toBe('Wish');
    expect(chosen(0)).toBe('Wish');
  });
});
