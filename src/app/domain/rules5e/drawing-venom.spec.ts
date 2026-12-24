import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { asideUsesOf, doAside, minutesAside } from '@axe/domain/rules5e/casting-aside';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const monster = (id: string, edition: RulesEdition): Creature =>
  rulesShelf(edition).monsters.find((one) => one.id === id)!;
const SAGE = dummy({ hp: 90, skills: { nature: 4 } });

/** Somebody with a kit for poison and nobody to fight, with some creatures lying dead off the board. */
function among(
  ids: readonly string[],
  { edition = '5.2.1', me = SAGE }: { edition?: RulesEdition; me?: Creature } = {}
) {
  const battle = battleOf(
    [
      ['me', me, 5, 5],
      ['pal', dummy({ hp: 90 }), 6, 5],
    ],
    { edition }
  );
  battle.turn = '';
  battle.goods = { 'poisoners-kit': 1 };
  battle.carcasses = ids.map((id, nth) => ({ id: `dead-${nth}`, creature: monster(id, edition) }));
  battle.bestiary = { ...battle.bestiary, of: ({ id }: { id: string }) => monster(id, edition) } as Battle['bestiary'];
  return { battle, me: fighterIn(battle, 'me'), pal: fighterIn(battle, 'pal') };
}

const drawsOf = (battle: Battle, who: Fighter): string[] =>
  asideUsesOf(battle, who)
    .filter(({ key, isReady }) => isReady && key.endsWith('/draw'))
    .map(({ key }) => key.split('/')[2]);

const draws = (battle: Battle, who: Fighter, id: string, ...dice: (readonly [number, number])[]) =>
  doAside(battle, who, { key: `action/gear/${id}/draw` }, rolls(...dice));

describe('drawing poison out of a creature', () => {
  it('takes a kit for that, 1d6 minutes, and a creature that lies dead or can do nothing', () => {
    const { battle, me, pal } = among(['giant-scorpion', 'giant-scorpion', 'wyvern', 'goblin-warrior', 'assassin']);
    expect(drawsOf(battle, me)).toEqual(['venom-of-giant-scorpion', 'wyvern-poison']);
    expect(minutesAside(battle, me, 'action/gear/wyvern-poison/draw')).toBe('1d6');
    battle.goods = {};
    expect(drawsOf(battle, me)).toEqual([]);
    battle.goods = { 'poisoners-kit': 1 };
    battle.carcasses = [];
    pal.creature = monster('giant-scorpion', '5.2.1');
    expect(drawsOf(battle, me)).toEqual([]);
    pal.effects.push({ name: 'x', from: 'me', condition: 'unconscious' });
    expect(drawsOf(battle, me)).toEqual(['venom-of-giant-scorpion']);
    Object.assign(pal, { dead: true, dust: true });
    expect(drawsOf(battle, me)).toEqual([]);
  });

  it('is a check of Nature of 20, and leaves none in that creature for anybody', () => {
    const { battle, me, pal } = among(['giant-scorpion']);
    expect(draws(battle, me, 'venom-of-giant-scorpion', [16, 20])).toMatchObject([
      { is: 'use' },
      { is: 'save', ability: 'int', dc: 20, made: true, check: true },
    ]);
    expect(battle.goods).toEqual({ 'poisoners-kit': 1, 'venom-of-giant-scorpion': 1 });
    expect([drawsOf(battle, me), drawsOf(battle, pal)]).toEqual([[], []]);
  });

  it('comes to nothing for whoever fails, which another may try yet', () => {
    const { battle, me, pal } = among(['giant-scorpion']);
    expect(draws(battle, me, 'venom-of-giant-scorpion', [15, 20])).toMatchObject([{ is: 'use' }, { made: false }]);
    expect([battle.goods, me.hp]).toEqual([{ 'poisoners-kit': 1 }, 90]);
    expect([drawsOf(battle, me), drawsOf(battle, pal)]).toEqual([[], ['venom-of-giant-scorpion']]);
  });

  it('gets the poison onto whoever fails by five or more', () => {
    const { battle, me } = among(['wyvern']);
    draws(battle, me, 'wyvern-poison', [11, 20], [6, 6], [6, 6], [6, 6], [6, 6], [6, 6], [6, 6], [6, 6], [1, 20]);
    expect(me.hp).toBe(48);
  });

  it('is done the better by one practised with the kit, with advantage where it knows Nature as well', () => {
    const tools = { 'poisoners-kit': 2 };
    const made = (me: Creature, ...dice: (readonly [number, number])[]): boolean => {
      const { battle, me: who } = among(['wyvern'], { me });
      draws(battle, who, 'wyvern-poison', ...dice, [1, 6], [1, 6], [1, 6], [1, 6], [1, 6], [1, 6], [1, 6], [20, 20]);
      return battle.goods?.['wyvern-poison'] === 1;
    };
    expect(made(dummy({ hp: 90 }), [18, 20])).toBe(false);
    expect(made(dummy({ hp: 90, tools }), [18, 20])).toBe(true);
    expect(made(dummy({ hp: 90, tools, skills: { nature: 4 } }), [2, 20], [16, 20])).toBe(true);
  });

  it('is told by the older rules of the poisons sold alone', () => {
    const { battle, me } = among(['giant-scorpion', 'giant-poisonous-snake', 'purple-worm'], { edition: '5.1' });
    expect(drawsOf(battle, me)).toEqual(['serpent-venom', 'purple-worm-poison']);
  });
});
