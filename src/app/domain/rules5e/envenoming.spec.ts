import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import { askingWith, PASS } from '@axe/domain/rules5e/asking';
import { type Battle, type Fighter, freshTurn, hasCondition } from '@axe/domain/rules5e/battle';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import { envenomable, washOff } from '@axe/domain/rules5e/envenoming';
import { fixturesAbout } from '@axe/domain/rules5e/fixtures';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { touchDoors } from '@axe/domain/rules5e/laid-things';
import type { AttackAction, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { walk } from '@axe/domain/rules5e/walking';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

type Die = readonly [number, number];
const FAILS: Die = [1, 20];
const SAVES: Die = [20, 20];
const HITS: Die = [15, 20];

const blow = (name: string, type: 'piercing' | 'slashing' | 'bludgeoning', far = false): AttackAction => ({
  kind: 'attack',
  name,
  text: '',
  bonus: 5,
  ...(far ? { to: 'ranged', range: [80, 320] } : { to: 'melee', reach: 5 }),
  hit: { damage: [{ dice: '1d6', type }] },
});

/** A hero with some poison beside a foe it can strike. */
function armed(
  edition: RulesEdition,
  poison: string,
  { blows = [blow('Shortsword', 'piercing')], doses = 1 }: { blows?: AttackAction[]; doses?: number } = {}
): [Battle, Fighter, Fighter] {
  const battle = battleOf(
    [
      ['hero', dummy({ actions: blows }), 5, 5],
      ['foe', dummy({ hp: 200 }), 6, 5],
    ],
    { edition }
  );
  battle.goods = { [poison]: doses };
  battle.turn = 'hero';
  return [battle, fighterIn(battle, 'hero'), fighterIn(battle, 'foe')];
}

/** Has the hero do something in a turn of its own, and tells what the foe has lost by it. */
function inTurn(battle: Battle, key: string, dice: readonly Die[], order: object = {}): number {
  const [hero, foe] = ['hero', 'foe'].map((id) => fighterIn(battle, id));
  hero.spent = freshTurn();
  const { hp } = foe;
  expect(doByHand(battle, hero, { key, ...order }, rolls(...dice)), key).not.toBeNull();
  return hp - foe.hp;
}

const strike = (battle: Battle, name: string, ...dice: Die[]): number =>
  inTurn(battle, `action/blow/${name}`, dice, { targets: ['foe'] });

const mayDo = (battle: Battle, key: string): boolean =>
  handUsesOf(battle, fighterIn(battle, 'hero')).some((one) => one.key === key && one.isReady);

describe('poison on a weapon', () => {
  it('is put on what cuts or pierces, and on nothing that crushes', () => {
    const blows = [blow('Mace', 'bludgeoning'), blow('Shortsword', 'piercing'), blow('Longsword', 'slashing')];
    const [battle, hero] = armed('5.1', 'serpent-venom', { blows });
    expect(envenomable(battle, hero, 'serpent-venom')).toEqual({
      weapons: ['Shortsword', 'Longsword'],
      ammo: [],
      laid: [],
    });
    const [dull] = armed('5.1', 'serpent-venom', { blows: [blow('Mace', 'bludgeoning')] });
    expect(mayDo(dull, 'action/gear/serpent-venom/coat')).toBe(false);
  });

  it('asks a save at each hit for a minute by the older rules, where it is the basic sort', () => {
    const [battle, hero] = armed('5.1', 'basic-poison');
    expect(inTurn(battle, 'action/gear/basic-poison/coat', [])).toBe(0);
    expect(hero.effects[0]).toMatchObject({
      turns: 10,
      boon: { venomed: { of: 'basic-poison', weapon: 'Shortsword' } },
    });
    expect(strike(battle, 'Shortsword', HITS, [2, 6], [3, 4], FAILS)).toBe(5);
    expect(strike(battle, 'Shortsword', HITS, [2, 6], [3, 4], SAVES)).toBe(2);
    expect(strike(battle, 'Shortsword', FAILS)).toBe(0);
    expect(strike(battle, 'Shortsword', HITS, [2, 6], [4, 4], FAILS)).toBe(6);
  });

  it('does its harm once with no save by the newer rules, and takes a bonus action to put on', () => {
    const [battle, hero] = armed('5.2.1', 'basic-poison');
    expect(mayDo(battle, 'action/gear/basic-poison/coat')).toBe(false);
    inTurn(battle, 'bonus/gear/basic-poison/coat', []);
    expect(battle.goods).toEqual({});
    expect(strike(battle, 'Shortsword', FAILS)).toBe(0);
    expect(strike(battle, 'Shortsword', HITS, [2, 6], [3, 4])).toBe(5);
    expect(hero.effects).toEqual([]);
    expect(strike(battle, 'Shortsword', HITS, [2, 6], [3, 4])).toBe(2);
  });

  it('is on it till it wounds somebody where it is one of the vials that go through a wound', () => {
    const [battle, hero] = armed('5.1', 'serpent-venom');
    inTurn(battle, 'action/gear/serpent-venom/coat', []);
    expect(hero.effects[0].turns).toBeGreaterThan(1000);
    expect(strike(battle, 'Shortsword', FAILS)).toBe(0);
    expect(strike(battle, 'Shortsword', HITS, [2, 6], [3, 6], [3, 6], [3, 6], FAILS)).toBe(11);
    expect(strike(battle, 'Shortsword', HITS, [2, 6])).toBe(2);
  });

  it('takes a wound to get in, but for the basic sort of the older rules, for which a hit is enough', () => {
    for (const [edition, poison, stays] of [
      ['5.1', 'serpent-venom', true],
      ['5.2.1', 'basic-poison', true],
      ['5.1', 'basic-poison', false],
    ] as const) {
      const [battle, hero, foe] = armed(edition, poison);
      foe.creature = { ...foe.creature, immune: ['piercing'] };
      inTurn(battle, `${edition === '5.1' ? 'action' : 'bonus'}/gear/${poison}/coat`, []);
      expect(strike(battle, 'Shortsword', HITS, [2, 6], [3, 4], FAILS), `${edition} ${poison}`).toBe(stays ? 0 : 3);
      expect(hero.effects).toHaveLength(1);
    }
  });

  it('is on a stone to sling where a hit is enough for it', () => {
    const [battle, hero] = armed('5.1', 'basic-poison');
    hero.creature = adventurerOf('rogue', 1, '5.1', { pack: { weapons: [], ammo: { stone: 5 } } });
    expect(envenomable(battle, hero, 'basic-poison').ammo).toEqual(['stone']);
    expect(envenomable(battle, hero, 'serpent-venom').ammo).toEqual([]);
    expect(envenomable({ ...battle, edition: '5.2.1' }, hero, 'basic-poison').ammo).toEqual([]);
  });

  it('has its dice doubled by a critical hit where it is more of the harm of that hit', () => {
    const [battle] = armed('5.2.1', 'basic-poison');
    inTurn(battle, 'bonus/gear/basic-poison/coat', []);
    expect(strike(battle, 'Shortsword', [20, 20], [2, 6], [3, 6], [3, 4], [4, 4])).toBe(12);
  });

  it('gives way to another put on the same weapon, and leaves that on any other be', () => {
    const blows = [blow('Shortsword', 'piercing'), blow('Longsword', 'slashing')];
    const [battle, hero] = armed('5.1', 'serpent-venom', { blows, doses: 4 });
    const coat = (pick: string): void => {
      const key = '0/coats/hero/hero//gear/serpent-venom/coat';
      battle.asking = askingWith(() => false, [{ key, pick }]);
      inTurn(battle, 'action/gear/serpent-venom/coat', []);
    };
    const coated = () => hero.effects.map(({ boon }) => boon?.venomed?.weapon);
    coat('Longsword');
    expect(coated()).toEqual(['Longsword']);
    coat('Longsword');
    expect(coated()).toEqual(['Longsword']);
    coat('Shortsword');
    expect(coated().sort()).toEqual(['Longsword', 'Shortsword']);
  });

  it('is not wasted by one who will not say what it goes on', () => {
    const blows = [blow('Shortsword', 'piercing'), blow('Longsword', 'slashing')];
    const [battle, hero] = armed('5.1', 'serpent-venom', { blows });
    battle.asking = askingWith(() => false, [{ key: '0/coats/hero/hero//gear/serpent-venom/coat', pick: PASS }]);
    inTurn(battle, 'action/gear/serpent-venom/coat', []);
    expect(hero.effects.map(({ boon }) => boon?.venomed?.weapon)).toEqual(['Shortsword']);
  });

  it('is on three pieces of ammunition where it is the basic sort, each gone as it is shot', () => {
    const [battle, hero, foe] = armed('5.1', 'basic-poison', {
      blows: [{ ...blow('Shortbow', 'piercing', true), arm: 'shortbow' }],
    });
    hero.quiver = { arrow: 20 };
    foe.at += 3;
    inTurn(battle, 'action/gear/basic-poison/coat', []);
    expect(hero.effects[0].boon?.venomed).toEqual({ of: 'basic-poison', ammo: 'arrow', left: 3 });
    expect(strike(battle, 'Shortbow', HITS, [2, 6], [3, 4], FAILS)).toBe(5);
    expect(strike(battle, 'Shortbow', FAILS)).toBe(0);
    expect(hero.effects[0].boon?.venomed?.left).toBe(1);
    battle.ground.cells[hero.at - 3] = GROUND.door | GROUND.opaque;
    battle.locks = [{ cells: [hero.at - 3] }];
    const [{ id }] = fixturesAbout(battle);
    inTurn(battle, 'action/blow/Shortbow', [HITS], { targets: [id] });
    expect(hero.effects).toEqual([]);
  });

  it('is on a trap laid down with it, stays on that as it is taken up, and gets into the first it wounds', () => {
    const [battle, hero, foe] = armed('5.2.1', 'serpent-venom', { blows: [] });
    battle.goods = { ...battle.goods, 'hunting-trap': 1 };
    foe.at += 1;
    const at = hero.at + 1;
    const lays = { key: 'action/gear/hunting-trap/lay', at };
    expect(envenomable(battle, hero, 'basic-poison').laid).toEqual([]);
    inTurn(battle, 'bonus/gear/serpent-venom/coat', []);
    expect(hero.effects[0].boon?.venomed).toEqual({ of: 'serpent-venom', laid: 'hunting-trap' });
    inTurn(battle, lays.key, [], lays);
    expect([battle.standing[0].venom, hero.effects]).toEqual(['serpent-venom', []]);
    inTurn(battle, 'action/gear/hunting-trap/gather', [], { at });
    expect([battle.standing, hero.effects[0].boon?.venomed?.laid]).toEqual([[], 'hunting-trap']);
    inTurn(battle, lays.key, [], lays);
    battle.turn = 'foe';
    walk(battle, foe, [foe.at, at], 30, rolls([2, 4], FAILS, [1, 6], [2, 6], [3, 6], FAILS));
    expect([200 - foe.hp, battle.standing[0].venom]).toEqual([8, undefined]);
  });

  it('stays on a trap that snaps shut on somebody without wounding them', () => {
    const [battle, hero, foe] = armed('5.2.1', 'serpent-venom', { blows: [] });
    battle.goods = { ...battle.goods, 'hunting-trap': 1 };
    foe.creature = { ...foe.creature, immune: ['piercing'] };
    foe.at += 1;
    const at = hero.at + 1;
    inTurn(battle, 'bonus/gear/serpent-venom/coat', []);
    inTurn(battle, 'action/gear/hunting-trap/lay', [], { at });
    battle.turn = 'foe';
    walk(battle, foe, [foe.at, at], 30, rolls([2, 4], FAILS));
    expect([foe.at, foe.hp, battle.standing[0].venom]).toEqual([at, 200, 'serpent-venom']);
  });

  it.each(['5.1', '5.2.1'] as const)(
    'is on caltrops spread with it, and on no trap laid down before them, and gets into the first they wound (SRD %s)',
    (edition) => {
      const [battle, hero, foe] = armed(edition, 'serpent-venom', { blows: [] });
      battle.goods = { ...battle.goods, caltrops: 2 };
      const coat = handUsesOf(battle, hero).find(({ key }) => key.endsWith('/gear/serpent-venom/coat'))!.key;
      inTurn(battle, coat, []);
      expect(hero.effects[0].boon?.venomed).toEqual({ of: 'serpent-venom', laid: 'caltrops' });
      battle.goods = { ...battle.goods, 'hunting-trap': 1 };
      inTurn(battle, 'action/gear/hunting-trap/lay', [], { at: hero.at - 1 });
      foe.at += 1;
      const at = hero.at + 1;
      inTurn(battle, 'action/gear/caltrops/lay', [], { at });
      expect(battle.standing.map(({ venom }) => venom)).toEqual([undefined, 'serpent-venom']);
      expect(hero.effects).toEqual([]);

      battle.turn = 'foe';
      foe.spent.hasty = true;
      walk(battle, foe, [foe.at, at], 30, rolls(FAILS, [1, 6], [2, 6], [3, 6], FAILS));
      expect([200 - foe.hp, battle.standing[1].venom]).toEqual([7, undefined]);
    }
  );

  it('is washed off by going under water', () => {
    const [battle, hero] = armed('5.1', 'serpent-venom');
    inTurn(battle, 'action/gear/serpent-venom/coat', []);
    expect(washOff(battle)).toEqual([]);
    expect(hero.effects).toHaveLength(1);
    battle.ground = { ...battle.ground, waters: new Map([[hero.at, 10]]) };
    washOff(battle);
    expect(hero.effects).toEqual([]);
  });
});

describe('poison got at somebody some other way', () => {
  it('is swallowed only by one that can do nothing about it', () => {
    const [battle, , foe] = armed('5.2.1', 'truth-serum');
    const order = { targets: ['foe'] };
    expect(
      doByHand(battle, fighterIn(battle, 'hero'), { key: 'action/gear/truth-serum/feed', ...order }, rolls())
    ).toBeNull();
    foe.effects.push({ name: 'test', from: 'hero', condition: 'unconscious' });
    inTurn(battle, 'action/gear/truth-serum/feed', [FAILS], order);
    expect([hasCondition(foe, 'poisoned'), battle.goods]).toEqual([true, {}]);
  });

  it('is blown into the face of one beside whoever has it', () => {
    const [battle, , foe] = armed('5.1', 'essence-of-ether');
    inTurn(battle, 'action/gear/essence-of-ether/blow', [FAILS], { targets: ['foe'] });
    expect([hasCondition(foe, 'poisoned'), hasCondition(foe, 'unconscious')]).toEqual([true, true]);
  });

  it('is smeared on a door, and gets whoever opens that with its hands, but nobody that saw it put there', () => {
    const [battle, hero, foe] = armed('5.1', 'crawler-mucus');
    const door = hero.at - 1;
    battle.ground.cells[door] = GROUND.door | GROUND.opaque;
    foe.at += 12;
    battle.ground.cells[hero.at + 3] = GROUND.solid | GROUND.opaque;
    expect(doByHand(battle, hero, { key: 'action/gear/crawler-mucus/smear', at: hero.at + 1 }, rolls())).toBeNull();
    inTurn(battle, 'action/gear/crawler-mucus/smear', [], { at: door });
    expect(touchDoors(battle, hero, [door], rolls(FAILS))).toEqual([]);
    const knew = battle.standing[0].knownTo?.includes('foe') === true;
    battle.standing[0].knownTo = ['hero'];
    touchDoors(battle, foe, [door + 1], rolls(FAILS));
    expect(hasCondition(foe, 'paralyzed')).toBe(false);
    foe.at = door - 1;
    walk(battle, foe, [door - 1, door], 30, rolls(FAILS));
    expect([knew, hasCondition(foe, 'paralyzed'), battle.standing]).toEqual([false, true, []]);
    expect(foe.at).toBe(door - 1);
  });
});
