import { type Battle, type Fighter, freshTurn, hasCondition, isUp } from '@axe/domain/rules5e/battle';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import { doAside, secondsAside } from '@axe/domain/rules5e/casting-aside';
import { takeStep } from '@axe/domain/rules5e/choose';
import { feetLeft, speedOf } from '@axe/domain/rules5e/conditions';
import type { Goods } from '@axe/domain/rules5e/gear-goods';
import { goOff } from '@axe/domain/rules5e/going';
import { doByHand, type HandOrder, type HandUse, handUsesOf } from '@axe/domain/rules5e/hand';
import { hurt, shove } from '@axe/domain/rules5e/harm';
import { leaveLying } from '@axe/domain/rules5e/laid-things';
import type { Creature, CreatureAction, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { enterWhereMoved } from '@axe/domain/rules5e/standing-spells';
import { harmThing, thingIn, tieIdOf } from '@axe/domain/rules5e/struck-things';
import { harmOfTreading } from '@axe/domain/rules5e/trodden-ground';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { walk } from '@axe/domain/rules5e/walking';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const FAILS = [1, 20] as const;
const SAVES = [20, 20] as const;
const DEFT = dummy({ scores: [10, 16, 10, 10, 10, 10] });

/** A hero with some goods, a friend, and a foe two cells off, in a fight by the rules of an edition. */
function fightWith(
  edition: RulesEdition,
  goods: Goods,
  { hero = DEFT, foe = dummy({ hp: 200 }), away = 2 }: { hero?: Creature; foe?: Creature; away?: number } = {}
): [Battle, Fighter, Fighter, Fighter] {
  const battle = battleOf(
    [
      ['hero', hero, 5, 5],
      ['friend', dummy({ hp: 200 }), 5, 6],
      ['foe', foe, 5 + away, 5],
    ],
    { edition }
  );
  battle.goods = { ...goods };
  return [battle, fighterIn(battle, 'hero'), fighterIn(battle, 'foe'), fighterIn(battle, 'friend')];
}

function gearOf(battle: Battle, who: Fighter): Record<string, HandUse> {
  return Object.fromEntries(
    handUsesOf(battle, who)
      .filter(({ key }) => key.includes('gear/'))
      .map((use) => [use.key, use])
  );
}

const keysOf = (battle: Battle, who: Fighter): string[] =>
  Object.values(gearOf(battle, who))
    .filter(({ isReady }) => isReady)
    .map(({ key }) => key)
    .sort();

/** Has somebody do something with its gear, which it has to be able to. */
function does(battle: Battle, who: Fighter, order: HandOrder, ...dice: (readonly [number, number])[]) {
  battle.turn = who.id;
  const beats = doByHand(battle, who, order, rolls(...dice));
  expect(beats, `${who.id}: ${order.key}`).not.toBeNull();
  return beats ?? [];
}

function newTurn(battle: Battle, who: Fighter, ...dice: (readonly [number, number])[]) {
  battle.turn = who.id;
  who.spent = freshTurn();
  return beginTurn(battle, who, rolls(...dice));
}

/** Several cells east of one, that first. */
const eastOf = (at: number, cells: number): number[] => Array.from({ length: cells + 1 }, (_, one) => at + one);

describe('gear thrown at a foe', () => {
  it('is thrown with a ranged attack nobody is practised at by the older rules', () => {
    const [battle, hero, foe] = fightWith('5.1', { acid: 1 });
    expect(gearOf(battle, hero)['action/gear/acid/throw']).toMatchObject({ sort: 'item', asks: 'foe', left: 1 });
    const [told] = does(battle, hero, { key: 'action/gear/acid/throw', targets: ['foe'] }, [9, 20], [4, 6], [5, 6]);
    expect(told).toMatchObject({ is: 'attack', roll: { total: 12 } });
    expect(foe.hp).toBe(191);
    expect(battle.goods).toEqual({});
    expect([hero.spent.action, keysOf(battle, hero)]).toEqual([true, []]);
  });

  it('is saved against by the newer rules, by what whoever throws it is practised and quick at', () => {
    const [battle, hero, foe] = fightWith('5.2.1', { acid: 2 });
    const beats = does(battle, hero, { key: 'action/gear/acid/throw', targets: ['foe'] }, [4, 6], [5, 6], FAILS);
    expect(beats.find(({ is }) => is === 'save')).toMatchObject({ ability: 'dex', dc: 13, made: false });
    expect(foe.hp).toBe(191);
    expect(battle.goods).toEqual({ acid: 1 });
  });

  it('gets no farther than twenty feet, and a net no farther than fifteen', () => {
    const near = (away: number): string[] => {
      const [battle, hero] = fightWith('5.2.1', { acid: 1, net: 1 }, { away });
      hero.spent.feet = 30;
      return ['acid', 'net'].filter(
        (id) => doByHand(battle, hero, { key: `action/gear/${id}/throw`, targets: ['foe'] }, rolls()) !== null
      );
    };
    expect([3, 4, 5].map(near)).toEqual([['acid'], ['acid'], []]);
    const [battle, hero] = fightWith('5.2.1', { net: 1 }, { away: 3 });
    hero.spent.feet = 30;
    expect(doByHand(battle, hero, { key: 'action/gear/net/throw', targets: ['foe'] }, rolls())).not.toBeNull();
  });

  it('takes the place of one of the attacks of the Attack action by the newer rules, each kind once', () => {
    const blow: CreatureAction = DEFT.actions![0];
    const several: CreatureAction = {
      kind: 'multi',
      name: 'Attack',
      text: '',
      attackAction: true,
      steps: [{ times: 3, of: ['Club'] }],
    };
    const [battle, hero] = fightWith('5.2.1', { acid: 5, net: 2 }, { hero: { ...DEFT, actions: [several, blow] } });
    expect(gearOf(battle, hero)['action/gear/acid/throw'].times).toBe(1);
    does(battle, hero, { key: 'action/gear/acid/throw', targets: ['foe'] }, SAVES);
    expect(hero.spent.pending).toEqual([expect.objectContaining({ times: 2 })]);
    expect(keysOf(battle, hero)).toContain('action/gear/net/throw');
    expect(keysOf(battle, hero)).not.toContain('action/gear/acid/throw');
    does(battle, hero, { key: 'action/gear/net/throw', targets: ['foe'] }, SAVES);
    expect(hero.spent.pending).toEqual([expect.objectContaining({ times: 1 })]);
    const [older, one] = fightWith('5.1', { acid: 5 }, { hero: { ...DEFT, actions: [several, blow] } });
    does(older, one, { key: 'action/gear/acid/throw', targets: ['foe'] }, FAILS);
    expect(one.spent.pending).toBeUndefined();
  });

  it('is holy water only to a fiend or one of the undead', () => {
    for (const [edition, dice, amount] of [
      ['5.1', [SAVES, [6, 6], [6, 6]], 12],
      ['5.2.1', [[8, 8], [8, 8], FAILS], 16],
    ] as const) {
      const wetted = (type: Creature['type']): number => {
        const [battle, hero, foe] = fightWith(edition, { 'holy-water': 1 }, { foe: dummy({ hp: 200, type, ac: 30 }) });
        const given = type === 'humanoid' && edition === '5.2.1' ? [FAILS] : dice;
        does(battle, hero, { key: 'action/gear/holy-water/throw', targets: ['foe'] }, ...given);
        return 200 - foe.hp;
      };
      expect(wetted('humanoid'), edition).toBe(0);
      expect(wetted('undead'), edition).toBeGreaterThanOrEqual(amount);
    }
  });

  it('sets alight whom alchemist’s fire hits, who is put out by an action', () => {
    const [battle, hero, foe] = fightWith('5.1', { 'alchemists-fire': 1 });
    does(battle, hero, { key: 'action/gear/alchemists-fire/throw', targets: ['foe'] }, [15, 20]);
    expect(foe.hp).toBe(200);
    newTurn(battle, foe, [3, 4]);
    expect(foe.hp).toBe(197);
    does(battle, foe, { key: 'action/plain/tend', targets: ['foe'] }, [10, 20]);
    expect(foe.effects).toEqual([]);
    const [newer, thrower, burnt] = fightWith('5.2.1', { 'alchemists-fire': 1 });
    does(newer, thrower, { key: 'action/gear/alchemists-fire/throw', targets: ['foe'] }, [4, 4], FAILS);
    expect(burnt.hp).toBe(196);
    newTurn(newer, burnt, [2, 4]);
    expect(burnt.hp).toBe(194);
    does(newer, burnt, { key: 'action/plain/tend', targets: ['foe'] });
    expect([burnt.effects.some(({ festers }) => festers), hasCondition(burnt, 'prone')]).toEqual([false, true]);
  });

  it('leaves one covered in oil the worse for the next fire, once', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const [battle, hero, foe] = fightWith(edition, { oil: 1 });
      does(battle, hero, { key: 'action/gear/oil/throw', targets: ['foe'] }, edition === '5.1' ? SAVES : FAILS);
      const burns = (): number => {
        const { hp } = foe;
        hurt(battle, foe, [{ type: 'fire', amount: 3 }], { name: 'test', by: 'hero' }, rolls());
        return hp - foe.hp;
      };
      hurt(battle, foe, [{ type: 'cold', amount: 1 }], { name: 'test', by: 'hero' }, rolls());
      expect([burns(), burns()], edition).toEqual([8, 3]);
    }
  });

  it('burns nobody any more that the fire itself brought down', () => {
    const [battle, hero, , friend] = fightWith('5.2.1', {});
    friend.hp = 3;
    friend.effects.push({ name: 'gear/oil', from: 'foe', boon: { oiled: true } });
    hurt(battle, friend, [{ type: 'fire', amount: 3 }], { name: 'test', by: 'foe' }, rolls());
    expect([friend.hp, friend.failed ?? 0, hero.hp > 0]).toEqual([0, 0, true]);
  });

  it('holds with a net whom it catches, and lies where it came down where it does not', () => {
    const [battle, hero, foe] = fightWith('5.2.1', { net: 1 });
    does(battle, hero, { key: 'action/gear/net/throw', targets: ['foe'] }, FAILS);
    expect(hasCondition(foe, 'restrained')).toBe(true);
    newTurn(battle, hero);
    expect(keysOf(battle, hero)).toEqual([]);
    newTurn(battle, foe);
    does(battle, foe, { key: 'action/plain/escape' }, [10, 20]);
    expect(hasCondition(foe, 'restrained')).toBe(false);
    newTurn(battle, hero);
    expect(keysOf(battle, hero)).toEqual(['action/gear/net/gather']);
    does(battle, hero, { key: 'action/gear/net/gather', at: foe.at, to: foe.at - 1 });
    expect(battle.goods).toEqual({ net: 1 });
    newTurn(battle, hero);
    expect(keysOf(battle, hero)).toEqual(['action/gear/net/throw']);
    does(battle, hero, { key: 'action/gear/net/throw', targets: ['foe'] }, SAVES);
    newTurn(battle, hero);
    expect(keysOf(battle, hero)).toEqual(['action/gear/net/gather']);
  });

  it('is nothing for a foe, or for one of the party with no hands', () => {
    const [battle, hero, foe] = fightWith('5.2.1', { acid: 1 });
    battle.turn = 'foe';
    expect(keysOf(battle, foe)).toEqual([]);
    battle.turn = 'hero';
    hero.creature = { ...hero.creature, type: 'beast' };
    hero.creature.actions = [];
    expect(keysOf(battle, hero)).toEqual([]);
    const [other, , , called] = fightWith('5.2.1', { acid: 1 });
    other.turn = 'friend';
    expect(keysOf(other, called)).toEqual(['action/gear/acid/throw']);
    called.called = { id: 'sprite' };
    expect(keysOf(other, called)).toEqual([]);
  });
});

describe('gear and what bears on whoever would use it', () => {
  const deft = (edition: RulesEdition): [Battle, Fighter] => {
    const [battle, hero] = fightWith(edition, { acid: 1, caltrops: 1 });
    return [battle, hero];
  };

  it('is not at hand in a shape it has gone into, and is in one that wears it', () => {
    for (const [gear, keys] of [
      ['merged', []],
      ['worn', ['action/gear/acid/throw', 'action/gear/caltrops/lay']],
    ] as const) {
      const [battle, hero] = deft('5.2.1');
      Object.assign(hero, { form: { id: 'ape', hp: 20, maxHp: 20, gear }, unshaped: hero.creature });
      expect(keysOf(battle, hero), gear).toEqual(keys);
    }
  });

  it('is thrown by one that has pledged its action to attacks by the newer rules, as nothing else is used', () => {
    for (const [edition, keys] of [
      ['5.1', []],
      ['5.2.1', ['action/gear/acid/throw']],
    ] as const) {
      const [battle, hero] = deft(edition);
      hero.spent.pledged = true;
      expect(keysOf(battle, hero), edition).toEqual(keys);
    }
  });

  it('is thrown by the newer rules by none whose attacks are spent, though it may lay what it has', () => {
    const [battle, hero] = deft('5.2.1');
    hero.effects.push({ name: 'slow', from: 'foe', boon: { oneAttack: 'turn' } });
    expect(keysOf(battle, hero)).toEqual(['action/gear/acid/throw', 'action/gear/caltrops/lay']);
    hero.spent.attacks = 1;
    expect(keysOf(battle, hero)).toEqual(['action/gear/caltrops/lay']);
  });
});

describe('gear laid on the ground', () => {
  it('has caltrops stop whoever comes onto them, and slow it till it is healed by the older rules', () => {
    const [battle, hero, foe] = fightWith('5.1', { caltrops: 1 }, { away: 6 });
    does(battle, hero, { key: 'action/gear/caltrops/lay', at: hero.at + 1 });
    expect(battle.goods).toEqual({});
    battle.turn = 'foe';
    foe.spent.hasty = true;
    const way = [foe.at, foe.at - 1, foe.at - 2, foe.at - 3, foe.at - 4, foe.at - 5];
    walk(battle, foe, way, 30, rolls([14, 20]));
    expect([foe.at, foe.hp]).toEqual([hero.at + 1, 199]);
    expect([feetLeft(battle, foe), speedOf(battle, foe)]).toEqual([0, 20]);
    newTurn(battle, foe);
    expect(feetLeft(battle, foe)).toBe(20);
  });

  it('has whoever they catch go no farther, in the turn of another too, with its own left whole', () => {
    for (const turn of ['foe', 'hero']) {
      const [battle, hero, foe] = fightWith('5.1', { caltrops: 1 }, { away: 6 });
      const at = hero.at - 20 + 1;
      does(battle, hero, { key: 'action/gear/caltrops/lay', at });
      hero.reacted = true;
      battle.turn = turn;
      Object.assign(foe, { at: at + 3 });
      foe.spent.hasty = true;
      walk(battle, foe, [at + 3, at + 2, at + 1, at, at - 1, at - 2], 30, rolls([14, 20]));
      expect([foe.at, feetLeft(battle, foe)], turn).toEqual([at, turn === 'foe' ? 0 : 5]);
    }
  });

  it('leaves nothing of its own moving to one they catch as it goes off by something else', () => {
    const [battle, hero, foe] = fightWith('5.1', { caltrops: 1 }, { away: 6 });
    const at = hero.at - 20 + 1;
    does(battle, hero, { key: 'action/gear/caltrops/lay', at });
    battle.turn = 'foe';
    Object.assign(foe, { at: at + 3 });
    foe.spent.hasty = true;
    goOff(battle, foe, 'test', { feet: 30 }, at, rolls([14, 20]));
    expect([foe.at, foe.hp, feetLeft(battle, foe)]).toEqual([at, 199, 0]);
  });

  it('is no matter of care to one shoved over it', () => {
    const [battle, hero, , friend] = fightWith('5.1', { caltrops: 1 });
    does(battle, hero, { key: 'action/gear/caltrops/lay', at: friend.at + 1 });
    const beats = shove(battle, { ...hero, at: friend.at - 1 } as Fighter, friend, 5, { name: 'x' }, rolls());
    enterWhereMoved(battle, beats, rolls(FAILS));
    expect([friend.at, friend.hp]).toEqual([hero.at + 21, 199]);
  });

  it('is gone around by whoever knows of it, for what it does to one besides its wound', () => {
    const [battle, hero, foe] = fightWith('5.2.1', { 'ball-bearings': 1 }, { away: 6 });
    expect(harmOfTreading(battle, foe)).toBeUndefined();
    does(battle, hero, { key: 'action/gear/ball-bearings/lay', at: hero.at + 2 });
    expect(harmOfTreading(battle, foe)?.(hero.at + 2)).toBeGreaterThan(0);
    expect(harmOfTreading(battle, foe)?.(hero.at + 4)).toBe(0);
  });

  it('has caltrops keep whoever comes onto them there till its next turn by the newer rules', () => {
    const [battle, hero, foe] = fightWith('5.2.1', { caltrops: 1 }, { away: 3 });
    does(battle, hero, { key: 'action/gear/caltrops/lay', at: hero.at + 1 });
    battle.turn = 'foe';
    walk(battle, foe, [foe.at, foe.at - 1, foe.at - 2], 30, rolls([14, 20]));
    expect([foe.at, foe.hp, speedOf(battle, foe)]).toEqual([hero.at + 1, 199, 0]);
    newTurn(battle, foe);
    expect(speedOf(battle, foe)).toBe(30);
  });

  it('has bearings fell whoever comes onto them, over ten feet each way', () => {
    const [battle, hero, foe] = fightWith('5.2.1', { 'ball-bearings': 1 }, { away: 6 });
    does(battle, hero, { key: 'action/gear/ball-bearings/lay', at: hero.at + 2 });
    expect(battle.standing[0].cells).toHaveLength(4);
    battle.turn = 'foe';
    walk(battle, foe, [foe.at, foe.at - 1, foe.at - 2, foe.at - 3], 30, rolls([9, 20]));
    expect([hasCondition(foe, 'prone'), foe.at]).toEqual([true, foe.at]);
  });

  it('is gone through with care at half the speed by the older rules, with no save', () => {
    const [battle, hero, , friend] = fightWith('5.1', { caltrops: 1 });
    does(battle, hero, { key: 'action/gear/caltrops/lay', at: friend.at + 1 });
    battle.turn = 'friend';
    const before = feetLeft(battle, friend);
    walk(battle, friend, eastOf(friend.at, 2), before, rolls(FAILS));
    expect([friend.hp, friend.at, before - feetLeft(battle, friend)]).toEqual([200, hero.at + 22, 15]);
  });

  it('has a trap hold whoever steps on it, bitten at every try that fails, till somebody frees it', () => {
    const [battle, hero, foe] = fightWith('5.1', { 'hunting-trap': 1 }, { away: 3 });
    does(battle, hero, { key: 'action/gear/hunting-trap/lay', at: hero.at + 1 });
    battle.turn = 'foe';
    walk(battle, foe, [foe.at, foe.at - 1, foe.at - 2], 30, rolls([4, 4], FAILS));
    expect([foe.at, foe.hp, feetLeft(battle, foe)]).toEqual([hero.at + 1, 196, 0]);
    newTurn(battle, foe);
    expect(feetLeft(battle, foe)).toBe(0);
    does(battle, foe, { key: 'action/plain/escape' }, [12, 20]);
    expect([foe.hp, foe.effects.length]).toEqual([195, 1]);
    newTurn(battle, foe);
    does(battle, foe, { key: 'action/plain/escape' }, [13, 20]);
    expect([foe.hp, foe.effects.length]).toEqual([195, 0]);
  });

  it('has a trap spring once', () => {
    const [battle, hero, foe] = fightWith('5.1', { 'hunting-trap': 1 }, { away: 3 });
    does(battle, hero, { key: 'action/gear/hunting-trap/lay', at: hero.at + 1 });
    expect(harmOfTreading(battle, hero)?.(hero.at + 1)).toBeGreaterThan(0);
    battle.turn = 'foe';
    const way = [foe.at, foe.at - 1, foe.at - 2];
    walk(battle, foe, way, 30, rolls([4, 4], FAILS));
    foe.effects = [];
    foe.at = way[0];
    foe.spent = freshTurn();
    expect(harmOfTreading(battle, hero)).toBeUndefined();
    walk(battle, foe, way, 30, rolls([4, 4], FAILS));
    expect([foe.at, foe.hp, foe.effects]).toEqual([way[2], 196, []]);
  });

  it('is laid nowhere something of its kind lies already, nor behind a wall', () => {
    const [battle, hero] = fightWith('5.2.1', { 'ball-bearings': 2 }, { away: 9 });
    const key = 'action/gear/ball-bearings/lay';
    const order = (more: number): HandOrder => ({ key, at: hero.at + more });
    does(battle, hero, order(1));
    newTurn(battle, hero);
    expect(doByHand(battle, hero, order(1), rolls())).toBeNull();
    does(battle, hero, order(-2));
    const [walled, other] = fightWith('5.2.1', { 'ball-bearings': 1 });
    walled.ground.cells[other.at - 1] = GROUND.solid | GROUND.opaque;
    expect(doByHand(walled, other, order(-2), rolls())).toBeNull();
  });

  it('is gathered up again, over ten minutes with no fight on where it was strewn', () => {
    const [battle, hero, foe] = fightWith('5.2.1', { caltrops: 1, 'hunting-trap': 1 }, { away: 3 });
    does(battle, hero, { key: 'action/gear/caltrops/lay', at: hero.at - 1 });
    newTurn(battle, hero);
    does(battle, hero, { key: 'action/gear/hunting-trap/lay', at: hero.at + 1 });
    battle.turn = 'foe';
    walk(battle, foe, [foe.at, foe.at - 1, foe.at - 2], 30, rolls([4, 4], FAILS));
    newTurn(battle, hero);
    const trap = { key: 'action/gear/hunting-trap/gather', at: hero.at + 1 };
    expect(doByHand(battle, hero, trap, rolls())).toBeNull();
    foe.effects = [];
    expect(keysOf(battle, hero)).toEqual(['action/gear/hunting-trap/gather']);
    does(battle, hero, trap);
    expect([battle.goods, battle.standing.length]).toEqual([{ 'hunting-trap': 1 }, 1]);

    battle.turn = '';
    foe.dead = true;
    const key = 'action/gear/caltrops/gather';
    expect(secondsAside(battle, hero, key)).toBe(600);
    expect(doAside(battle, hero, { key, at: hero.at - 1 }, rolls())).not.toBeNull();
    expect([battle.goods, battle.standing]).toEqual([{ 'hunting-trap': 1, caltrops: 1 }, []]);
  });

  it('burns two rounds where oil was poured out and lit', () => {
    for (const [edition, as] of [
      ['5.1', 'action'],
      ['5.2.1', 'bonus'],
    ] as const) {
      const [battle, hero, foe] = fightWith(edition, { oil: 1, tinderbox: 1 }, { away: 2 });
      const at = hero.at + 1;
      does(battle, hero, { key: 'action/gear/oil/pour', at });
      expect(battle.goods).toEqual({ tinderbox: 1 });
      newTurn(battle, hero);
      does(battle, hero, { key: `${as}/gear/oil/light`, at });
      expect(battle.goods, edition).toEqual({ tinderbox: 1 });
      battle.turn = 'foe';
      walk(battle, foe, [foe.at, at], 30, rolls());
      expect(foe.hp, edition).toBe(195);
      endTurn(battle, foe, rolls());
      expect(foe.hp, `${edition}: once a turn`).toBe(195);
      newTurn(battle, foe);
      endTurn(battle, foe, rolls());
      expect(foe.hp, edition).toBe(190);
    }
  });
});

describe('gear used on somebody', () => {
  it('keeps one that lies dying from it with no check, ten times to a kit', () => {
    const [battle, hero, , friend] = fightWith('5.2.1', { 'healers-kit': 10 }, { away: 1 });
    expect(keysOf(battle, hero)).toEqual([]);
    friend.hp = 0;
    friend.effects = [{ name: 'dying', from: 'foe', condition: 'unconscious' }];
    expect(isUp(friend)).toBe(false);
    const key = 'action/gear/healers-kit/steady';
    expect(doByHand(battle, hero, { key, targets: ['foe'] }, rolls())).toBeNull();
    does(battle, hero, { key, targets: ['friend'] });
    expect([friend.steady, battle.goods]).toEqual([true, { 'healers-kit': 9 }]);
  });

  it('gives saves against poison with advantage for an hour, as a bonus action by the newer rules', () => {
    const [battle, hero] = fightWith('5.2.1', { antitoxin: 1 });
    does(battle, hero, { key: 'bonus/gear/antitoxin/drink' });
    expect(hero.effects[0]).toMatchObject({ turns: 600, boon: { savesWellAgainst: ['poisoned'] } });
    const [older, one, , friend] = fightWith('5.1', { antitoxin: 1 });
    does(older, one, { key: 'action/gear/antitoxin/drink', targets: ['friend'] });
    expect(friend.effects[0].boon?.savesWellAgainst).toEqual(['poison']);
    const [last, giver, , bones] = fightWith('5.1', { antitoxin: 1 });
    bones.creature = { ...bones.creature, type: 'undead' };
    expect(doByHand(last, giver, { key: 'action/gear/antitoxin/drink', targets: ['friend'] }, rolls())).toBeNull();
  });

  it('binds nobody but one that can do little about it', () => {
    const [battle, hero, foe] = fightWith('5.2.1', { rope: 2, manacles: 1 }, { away: 1 });
    expect(keysOf(battle, hero)).toEqual([]);
    foe.effects.push({ name: 'test', from: 'hero', condition: 'grappled' });
    expect(keysOf(battle, hero)).toEqual(['action/gear/manacles/bind', 'action/gear/rope/bind']);
    does(battle, hero, { key: 'action/gear/rope/bind', targets: ['foe'] }, [6, 20]);
    expect(hasCondition(foe, 'restrained')).toBe(false);
    newTurn(battle, hero);
    does(battle, hero, { key: 'action/gear/rope/bind', targets: ['foe'] }, [7, 20]);
    expect(hasCondition(foe, 'restrained')).toBe(true);
    newTurn(battle, hero);
    expect(keysOf(battle, hero)).toEqual(['action/gear/bonds/unhook', 'action/gear/manacles/bind']);
    foe.creature = { ...foe.creature, size: 'large' };
    expect(keysOf(battle, hero)).toEqual(['action/gear/bonds/unhook']);
  });

  it('leaves what bound somebody lying where the party counts what it has, and nothing where nobody does', () => {
    const [battle, hero, foe] = fightWith('5.2.1', { rope: 1 });
    leaveLying(battle, hero, 'gear/rope/bind', foe.at);
    expect(battle.standing).toMatchObject([{ spell: 'gear/rope/lay', cells: [foe.at] }]);
    battle.standing = [];
    battle.goods = undefined;
    leaveLying(battle, hero, 'gear/rope/bind', foe.at);
    expect(battle.standing).toEqual([]);
  });

  it('has what bound somebody broken as that is struck to bits, and gone from what the party has', () => {
    const [battle, hero, foe] = fightWith('5.2.1', { rope: 1 }, { away: 1 });
    foe.effects.push({ name: 'test', from: 'hero', condition: 'grappled' });
    does(battle, hero, { key: 'action/gear/rope/bind', targets: ['foe'] }, [20, 20]);
    const tie = foe.effects.find(({ name }) => name === 'gear/rope/bind')!;
    const struck = () => thingIn(battle, tieIdOf('foe', tie))!;
    harmThing(battle, struck(), [{ type: 'slashing', amount: 1 }], { by: 'friend', name: 'Axe' });
    expect([hasCondition(foe, 'restrained'), battle.goods]).toEqual([true, { rope: 1 }]);
    harmThing(battle, struck(), [{ type: 'slashing', amount: 1 }], { by: 'friend', name: 'Axe' });
    expect([hasCondition(foe, 'restrained'), battle.goods, battle.standing]).toEqual([false, {}, []]);
  });

  it('is got out of by whichever check comes off the easiest, and broken by the one that breaks it', () => {
    const bound = (scores: Creature['scores']): [Battle, Fighter] => {
      const [battle, hero, foe] = fightWith('5.2.1', { rope: 1 }, { away: 1, foe: dummy({ hp: 200, scores }) });
      foe.effects.push({ name: 'test', from: 'hero', condition: 'incapacitated' });
      does(battle, hero, { key: 'action/gear/rope/bind', targets: ['foe'] }, SAVES);
      foe.effects = foe.effects.filter(({ name }) => name !== 'test');
      newTurn(battle, foe);
      return [battle, foe];
    };
    const [battle, foe] = bound([10, 10, 10, 10, 10, 10]);
    const [, beat] = does(battle, foe, { key: 'action/plain/escape' }, [15, 20]);
    expect(beat).toMatchObject({ ability: 'dex', dc: 15, made: true });
    expect([battle.goods, battle.standing.map(({ spell }) => spell)]).toEqual([{ rope: 1 }, ['gear/rope/lay']]);
    const [other, brute] = bound([30, 10, 10, 10, 10, 10]);
    const [, burst] = does(other, brute, { key: 'action/plain/escape' }, [10, 20]);
    expect(burst).toMatchObject({ ability: 'str', dc: 20, made: true });
    expect([other.goods, other.standing]).toEqual([{}, []]);
  });

  it('is left where it is by one left to itself, but for a kit to keep a friend from dying', () => {
    const [battle, hero, , friend] = fightWith('5.2.1', { acid: 2, oil: 2, 'healers-kit': 3 }, { away: 1 });
    battle.turn = 'hero';
    beginTurn(battle, hero, rolls());
    while (takeStep(battle, hero, rolls()));
    expect([battle.goods, hero.spent.action]).toEqual([{ acid: 2, oil: 2, 'healers-kit': 3 }, true]);
    friend.hp = 0;
    friend.failed = 2;
    friend.effects = [{ name: 'dying', from: 'foe', condition: 'unconscious' }];
    newTurn(battle, hero);
    while (takeStep(battle, hero, rolls()));
    expect([battle.goods, friend.steady]).toEqual([{ acid: 2, oil: 2, 'healers-kit': 2 }, true]);
  });

  it('is used by one fast of hand with its bonus action, but for what is thrown in place of an attack', () => {
    const quick = { ...DEFT, traits: [{ kind: 'text', name: 'Fast Hands', text: '', does: 'fastHands' } as never] };
    const [battle, hero] = fightWith('5.2.1', { acid: 1, caltrops: 1 }, { hero: quick });
    expect(keysOf(battle, hero)).toEqual([
      'action/gear/acid/throw',
      'action/gear/caltrops/lay',
      'bonus/gear/caltrops/lay',
    ]);
    const [older, one] = fightWith('5.1', { acid: 1 }, { hero: quick });
    expect(keysOf(older, one)).toEqual(['action/gear/acid/throw', 'bonus/gear/acid/throw']);
  });
});
