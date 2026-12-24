import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import { asideUsesOf, doAside, secondsAside } from '@axe/domain/rules5e/casting-aside';
import { kindledWith, ownKinds, putDownToy, roveToys, toyIdOf } from '@axe/domain/rules5e/clockwork';
import type { Goods } from '@axe/domain/rules5e/gear-goods';
import { goodsLeft } from '@axe/domain/rules5e/gear-held';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { TOY_LAID } from '@axe/domain/rules5e/laid-gear';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { harmThing, thingsAbout } from '@axe/domain/rules5e/struck-things';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const PARTS = 'clockwork-parts';
const TOOLS = 'tinkers-tools';

describe('the clockwork devices of rock gnomes', () => {
  const { spells } = rulesShelf('5.1');
  const gnome = (edition: RulesEdition) =>
    adventurerOf('wizard', 1, edition, {
      spells: edition === '5.1' ? spells : rulesShelf(edition).spells,
      picks: { people: 'rock-gnome' },
    });

  function party(edition: RulesEdition, goods: Goods = {}): { battle: Battle; maker: Fighter; friend: Fighter } {
    const battle = battleOf(
      [
        ['a', gnome(edition), 5, 5],
        ['b', dummy(), 6, 5],
      ],
      { edition }
    );
    battle.goods = goods;
    return { battle, maker: fighterIn(battle, 'a'), friend: fighterIn(battle, 'b') };
  }

  const aside = (battle: Battle, who: Fighter) =>
    asideUsesOf(battle, who)
      .filter(({ key }) => key.includes('gear/device'))
      .map(({ key }) => key);
  const does = (battle: Battle, who: Fighter, key: string, at?: number) =>
    doAside(battle, who, { key, targets: [], ...(at === undefined ? {} : { at }) }, rolls());
  const devicesOf = ({ effects }: Fighter) => effects.map(({ name, turns }) => [name, turns]);

  it('are made in an hour by the older rules, with tools and materials that are there again once one goes no more', () => {
    const { battle, maker, friend } = party('5.1', { [PARTS]: 2, [TOOLS]: 1 });
    expect(aside(battle, friend)).toEqual([]);
    const makes = aside(battle, maker);
    expect(makes).toEqual(['toy', 'fire-starter', 'music-box'].map((kind) => `action/gear/device/make/device-${kind}`));
    expect(secondsAside(battle, maker, makes[0])).toBe(3600);
    expect(does(battle, maker, makes[2])).toMatchObject([{ is: 'use', name: 'gear/device/make' }]);
    expect(devicesOf(maker)).toEqual([['gear/device-music-box', 25 * 600]]);
    expect([goodsLeft(battle, PARTS), battle.goods?.[PARTS]]).toEqual([1, 2]);

    does(battle, maker, makes[1]);
    expect(goodsLeft(battle, PARTS)).toBe(0);
    expect(aside(battle, maker).filter((key) => key.includes('make'))).toEqual([]);
    does(battle, maker, 'action/gear/device-music-box/dismantle');
    expect([devicesOf(maker).length, goodsLeft(battle, PARTS)]).toEqual([1, 1]);
  });

  it('take tools by the older rules, and nothing at all by the newer, in ten minutes', () => {
    expect(aside(...pair(party('5.1', { [PARTS]: 2 })))).toEqual([]);
    expect(aside(...pair(party('5.1', { [TOOLS]: 1 })))).toEqual([]);
    const { battle, maker } = party('5.2.1');
    const makes = aside(battle, maker);
    expect(makes).toHaveLength(16);
    expect(secondsAside(battle, maker, makes[0])).toBe(600);
    does(battle, maker, 'action/gear/device/make/device-ignites');
    expect(devicesOf(maker)).toEqual([['gear/device-ignites', 8 * 600 + 100]]);
  });

  it('are no more than three at a time', () => {
    const { battle, maker } = party('5.2.1');
    for (const kind of ['sparks', 'sparks', 'mark']) does(battle, maker, `action/gear/device/make/device-${kind}`);
    expect(maker.effects).toHaveLength(3);
    expect(aside(battle, maker).filter((key) => key.includes('/make/'))).toEqual([]);
    expect(does(battle, maker, 'action/gear/device/make/device-wind')).toBeNull();
  });

  it('are seen to by the older rules for them to go for a day more, the one that has the least time left', () => {
    const { battle, maker } = party('5.1', { [PARTS]: 3, [TOOLS]: 1 });
    does(battle, maker, 'action/gear/device/make/device-toy');
    does(battle, maker, 'action/gear/device/make/device-toy');
    maker.effects[1].turns = 10;
    does(battle, maker, 'action/gear/device-toy/mend');
    expect(devicesOf(maker).map(([, turns]) => turns)).toEqual([15000, 15000]);
    battle.goods = { [PARTS]: 3 };
    expect(aside(battle, maker).filter((key) => key.includes('mend'))).toEqual([]);
    const newer = party('5.2.1');
    does(newer.battle, newer.maker, 'action/gear/device/make/device-wind');
    expect(aside(newer.battle, newer.maker).filter((key) => key.includes('mend'))).toEqual([]);
  });

  it('are touched by anybody with a bonus action by the newer rules, and dismantled by their maker', () => {
    const { battle, maker, friend } = party('5.2.1');
    does(battle, maker, 'action/gear/device/make/device-ignites');
    const inFight = (who: Fighter) => {
      battle.turn = who.id;
      return handUsesOf(battle, who)
        .filter(({ key }) => key.includes('device'))
        .map(({ key }) => key);
    };
    expect(inFight(friend)).toEqual(['bonus/gear/device-ignites/touch']);
    expect(inFight(maker)).toEqual(['action/gear/device-ignites/dismantle', 'bonus/gear/device-ignites/touch']);
    expect(kindledWith(battle, friend)).toBe('bonus');
    battle.turn = 'b';
    expect(doByHand(battle, friend, { key: 'bonus/gear/device-ignites/touch', targets: [] }, rolls())).toMatchObject([
      { is: 'use', who: 'b' },
    ]);
    expect(friend.spent.bonus).toBe(true);
  });

  it('light a torch with an action of whoever made them by the older rules', () => {
    const { battle, maker, friend } = party('5.1', { [PARTS]: 1, [TOOLS]: 1 });
    expect(kindledWith(battle, maker)).toBeUndefined();
    does(battle, maker, 'action/gear/device/make/device-fire-starter');
    expect([kindledWith(battle, maker), kindledWith(battle, friend)]).toEqual(['action', undefined]);
  });

  it('are broken by any harm where they go about, as tiny as they are, their maker having one less', () => {
    const { battle, maker } = party('5.1', { [PARTS]: 1, [TOOLS]: 1 });
    does(battle, maker, 'action/gear/device/make/device-toy');
    const at = maker.at + 1;
    putDownToy(battle, at);
    const [toy] = thingsAbout(battle);
    expect(toy).toMatchObject({ id: toyIdOf(at), ac: 5, hp: 1, spots: [{ at }], isPlain: true });
    const beats = harmThing(battle, toy, [{ type: 'fire', amount: 1 }], { name: 'x' });
    expect(beats[0]).toMatchObject({ is: 'struck', who: toyIdOf(at), hp: 0, broken: true });
    expect([battle.standing, thingsAbout(battle), ownKinds(maker)]).toEqual([[], [], []]);
  });

  it('have a toy go about by itself where it was put down, for nothing of a turn, till it is taken up or goes no more', () => {
    const { battle, maker, friend } = party('5.1', { [PARTS]: 1, [TOOLS]: 1 });
    does(battle, maker, 'action/gear/device/make/device-toy');
    battle.turn = 'b';
    const { cols } = battle.ground.grid;
    const beside = 5 * cols + 7;
    const key = 'bonus/gear/device-toy/lay';
    expect(doByHand(battle, friend, { key, targets: [], at: beside }, rolls())).not.toBeNull();
    expect([friend.spent.bonus, friend.spent.action, friend.spent.handled]).toEqual([undefined, undefined, true]);
    expect(battle.standing).toMatchObject([{ spell: TOY_LAID, from: 'a', cells: [beside] }]);
    expect(goodsLeft(battle, 'device-toy')).toBe(0);

    roveToys(battle, friend, rolls([1, 8]));
    expect(battle.standing[0].cells).toEqual([beside]);
    roveToys(battle, maker, rolls([1, 8]));
    const [{ cells = [], centre }] = battle.standing;
    expect([cells, centre]).toEqual([[beside - cols - 1], beside - cols - 1]);

    const corner = battle.standing[0].cells![0];
    for (const cell of [-1, 1, cols].map((by) => corner + by)) battle.ground.cells[cell] = GROUND.solid;
    for (const by of [-1, 0, 1]) battle.ground.cells[corner - cols + by] = GROUND.solid;
    battle.ground.cells[corner + cols - 1] = GROUND.solid;
    roveToys(battle, maker, rolls([1, 1]));
    expect(battle.standing[0].cells).toEqual([corner + cols + 1]);

    maker.effects = [];
    roveToys(battle, maker, rolls([1, 8]));
    expect(battle.standing).toEqual([]);
  });

  it('have a toy that is about only be set down, and be gone from there once it is taken apart', () => {
    const { battle, maker, friend } = party('5.1', { [PARTS]: 1, [TOOLS]: 1 });
    does(battle, maker, 'action/gear/device/make/device-toy');
    expect(aside(battle, friend)).toEqual(['action/gear/device-toy/lay']);
    does(battle, maker, 'action/gear/device-toy/lay', maker.at + 20);
    expect(battle.standing).toHaveLength(1);
    does(battle, maker, 'action/gear/device-toy/dismantle');
    expect(battle.standing).toEqual([]);
  });
});

function pair({ battle, maker }: { battle: Battle; maker: Fighter }): [Battle, Fighter] {
  return [battle, maker];
}
