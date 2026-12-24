import { checkOddsOf } from '@axe/domain/rules5e/ability-checks';
import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { breathesWater } from '@axe/domain/rules5e/breath';
import { scoreOf, speedOf } from '@axe/domain/rules5e/conditions';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { restShort } from '@axe/domain/rules5e/resting';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { exhaustionOf } from '@axe/domain/rules5e/weariness';
import { battleOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const at = (col: number, row: number): number => row * 20 + col;
type Placed = readonly [string, Creature, number, number];

/** One of the fifth level with something to drink in the pouch, a friend beside them and a foe off. */
function carrying(
  id: string,
  edition: RulesEdition,
  { role = 'wizard', others = [], leisure }: { role?: AdventurerRole; others?: readonly Placed[]; leisure?: true } = {}
) {
  const { spells } = rulesShelf(edition);
  const own = adventurerOf(role, 5, edition, { spells, seed: 'drinks' });
  const placed: Placed[] = [
    ['me', { ...own, hp: 200 }, 5, 5],
    ['friend', dummy({ hp: 200 }), 5, 6],
    ...(leisure ? [] : [['foe', dummy({ hp: 300 }), 12, 5] as const]),
    ...others,
  ];
  const battle: Battle = battleOf(placed, { edition, pouch: { [id]: 2 } });
  if (leisure) battle.leisure = true;
  return { battle, me: fighterIn(battle, 'me'), friend: fighterIn(battle, 'friend') };
}

const usesOf = (battle: Battle, me: Fighter) =>
  handUsesOf(battle, me).filter(({ key, isReady }) => isReady && key.includes('/pouch/'));

/** Has somebody given what there is in the pouch, and tells what came of it. */
function given(
  id: string,
  edition: RulesEdition,
  to = 'me',
  draw = rolls(),
  more: Parameters<typeof carrying>[2] = {}
) {
  const all = carrying(id, edition, more);
  const [use] = usesOf(all.battle, all.me);
  const beats: Beat[] = doByHand(all.battle, all.me, { key: use.key, targets: [to] }, draw) ?? [];
  return { ...all, use, beats, who: fighterIn(all.battle, to) };
}
const boonOf = (who: Fighter, name: string) => who.effects.find((one) => one.name === name);

describe.each(EDITIONS)('what is drunk, by the %s rules', (edition) => {
  const isOlder = edition === '5.1';

  it('gives the strength of a giant to one who has less, with an action or a bonus action by the edition', () => {
    const { use, who, battle } = given('potion-of-hill-giant-strength', edition, 'friend');
    expect(use.key).toMatch(isOlder ? /^action/ : /^bonus/);
    expect([scoreOf(who, 'str'), battle.pouch]).toEqual([21, { 'potion-of-hill-giant-strength': 1 }]);
    who.creature = { ...who.creature, scores: [24, 10, 10, 10, 10, 10] };
    expect(scoreOf(who, 'str')).toBe(24);
  });

  it('makes one larger or smaller for as many hours as the dice say', () => {
    const grown = given('potion-of-growth', edition, 'me', rolls([3, 4])).who;
    expect(boonOf(grown, 'potion-of-growth')).toMatchObject({
      boon: { grows: 'larger', checksWell: ['str'] },
      turns: isOlder ? 1800 : 100,
    });
    const { who, battle } = given('potion-of-diminution', edition, 'me', rolls([2, 4]));
    expect(boonOf(who, 'potion-of-diminution')?.turns).toBe(1200);
    expect(checkOddsOf(battle, who, { ability: 'str' }).mode).toBe('disadvantage');
  });

  it('turns one into a cloud till they put an end to that with a bonus action', () => {
    const { battle, me } = given('potion-of-gaseous-form', edition);
    expect(speedOf(battle, me, 'fly')).toBe(10);
    beginTurn(battle, me, rolls());
    const [end] = handUsesOf(battle, me).filter(({ key }) => key.includes('regain-form'));
    expect(end.key).toMatch(/^bonus/);
    doByHand(battle, me, { key: end.key }, rolls());
    expect(boonOf(me, 'potion-of-gaseous-form')).toBeUndefined();
  });

  it('has one win animals over, at will for an hour or once', () => {
    const wolf = rulesShelf(edition).monster('wolf');
    const { battle, me } = carrying('potion-of-animal-friendship', edition, { others: [['foe-wolf', wolf, 7, 5]] });
    const [use] = usesOf(battle, me);
    if (!isOlder) {
      doByHand(battle, me, { key: use.key, targets: ['foe-wolf'] }, rolls([1, 20]));
      expect(fighterIn(battle, 'foe-wolf').effects).toMatchObject([{ condition: 'charmed', from: 'me' }]);
      return;
    }
    doByHand(battle, me, { key: use.key, targets: ['me'] }, rolls());
    me.spent.action = false;
    const casts = () =>
      handUsesOf(battle, me).filter(({ key, isReady }) => isReady && /animal-friendship\/0@potion/.test(key));
    expect(casts()).toHaveLength(1);
    doByHand(battle, me, { key: casts()[0].key, targets: ['foe-wolf'] }, rolls([1, 20]));
    expect(fighterIn(battle, 'foe-wolf').effects).toMatchObject([{ condition: 'charmed', from: 'me' }]);
    me.spent.action = false;
    expect(casts()).toHaveLength(1);
  });

  it('breathes water for a time', () => {
    const { who } = given('potion-of-water-breathing', edition);
    expect([breathesWater(who), boonOf(who, 'potion-of-water-breathing')?.turns]).toEqual([
      true,
      isOlder ? 600 : 14400,
    ]);
  });

  it('reads minds, kept up by nobody in the newer book alone', () => {
    const { battle, me } = carrying('potion-of-mind-reading', edition);
    const [use] = usesOf(battle, me).filter(({ key }) => key.endsWith('/sense'));
    doByHand(battle, me, { key: use.key }, rolls());
    expect(me.holding).toBe(isOlder ? 'detect-thoughts' : undefined);
  });

  it('charms one by whoever they see next, for an hour', () => {
    const { me } = given('philter-of-love', edition);
    expect(me.effects).toMatchObject([{ name: 'philter-of-love', condition: 'charmed', from: 'friend' }]);
    const alone = carrying('philter-of-love', edition);
    alone.me.effects.push({ name: 'x', from: 'x', condition: 'blinded' });
    const [use] = usesOf(alone.battle, alone.me);
    doByHand(alone.battle, alone.me, { key: use.key, targets: ['me'] }, rolls());
    expect(boonOf(alone.me, 'philter-of-love')?.boon).toEqual({ smitten: true });
  });

  it('is poison to one who takes it for something else', () => {
    const fail = given('potion-of-poison', edition, 'friend', () => 0.01);
    expect(dealtTo(fail.beats, 'friend')).toEqual({ poison: isOlder ? 3 : 4 });
    expect(fail.who.effects.some(({ condition }) => condition === 'poisoned')).toBe(true);
    const saved = given('potion-of-poison', edition, 'friend', () => 0.95);
    expect(dealtTo(saved.beats, 'friend')).toEqual({ poison: isOlder ? 18 : 24 });
    expect(saved.who.effects).toEqual([]);
  });

  it('is rubbed in for ten minutes with no fight on, and takes more of it for one who is large', () => {
    expect(
      usesOf(carrying('oil-of-etherealness', edition).battle, carrying('oil-of-etherealness', edition).me)
    ).toEqual([]);
    const { who, battle } = given('oil-of-etherealness', edition, 'friend', rolls(), { leisure: true });
    expect(boonOf(who, 'oil-of-etherealness')).toMatchObject({ boon: { ethereal: { shunted: true } }, turns: 600 });
    expect(battle.pouch).toEqual({ 'oil-of-etherealness': 1 });
    const large = carrying('oil-of-slipperiness', edition, { leisure: true });
    large.friend.creature = { ...large.friend.creature, size: 'large' };
    const [use] = usesOf(large.battle, large.me);
    doByHand(large.battle, large.me, { key: use.key, targets: ['friend'] }, rolls());
    expect([boonOf(large.friend, 'oil-of-slipperiness')?.boon?.unbound, large.battle.pouch]).toEqual(['all', {}]);
  });

  it('is poured out on the ground as well, for hours', () => {
    const { battle, me } = carrying('oil-of-slipperiness', edition);
    const [use, ...others] = usesOf(battle, me);
    expect([use.key, use.asks, others]).toEqual(['action/pouch/oil-of-slipperiness/pour', 'place', []]);
    doByHand(battle, me, { key: use.key, at: at(8, 5) }, rolls());
    expect(battle.standing).toMatchObject([{ spell: 'grease', turns: 4800 }]);
    expect(battle.pouch).toEqual({ 'oil-of-slipperiness': 1 });
  });
});

describe('the potion of poison, by the 5.1 rules', () => {
  it('goes on harming whoever drank it, by a die less for each save, and is over with the last of them', () => {
    const { battle, who } = given('potion-of-poison', '5.1', 'friend', () => 0.01);
    const turn = (face: number) => {
      const beats = beginTurn(battle, who, () => 0.01);
      endTurn(battle, who, rolls([face, 20]));
      return dealtTo(beats, 'friend').poison ?? 0;
    };
    expect([turn(20), turn(1), turn(20), turn(20), turn(20)]).toEqual([3, 2, 2, 1, 0]);
    expect(who.effects).toEqual([]);
  });
});

describe('what the newer book alone has to drink', () => {
  it('takes all exhaustion and poison off one, whose hit dice give back their most for a day', () => {
    const { battle, me } = carrying('potion-of-vitality', '5.2.1');
    for (let level = 0; level < 3; level++) me.effects.push({ name: 'x', from: 'x', condition: 'exhaustion' });
    me.effects.push({ name: 'y', from: 'x', condition: 'poisoned' });
    const [use] = usesOf(battle, me);
    doByHand(battle, me, { key: use.key, targets: ['me'] }, rolls());
    expect([exhaustionOf(me), me.effects.map(({ name }) => name)]).toEqual([0, ['potion-of-vitality']]);
    me.hp = 100;
    const choices = { rollsOn: () => me.hp < 108, throwDie: () => 1, least: 0 };
    restShort(me, rolls(), choices as never);
    expect(me.hp).toBeGreaterThanOrEqual(107);
  });

  it('cures the sick, and what blinds and stills them', () => {
    const { battle, me } = carrying('elixir-of-health', '5.2.1');
    for (const condition of ['blinded', 'deafened', 'paralyzed'] as const)
      fighterIn(battle, 'friend').effects.push({ name: condition, from: 'x', condition });
    fighterIn(battle, 'friend').effects.push({ name: 'y', from: 'x', ails: 'disease' });
    const [use] = usesOf(battle, me);
    doByHand(battle, me, { key: use.key, targets: ['friend'] }, rolls());
    expect(fighterIn(battle, 'friend').effects).toEqual([]);
    expect(usesOf(carrying('elixir-of-health', '5.1').battle, me).length).toBe(1);
  });
});
