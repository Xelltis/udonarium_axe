import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { canReact, hasCondition } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { asideUsesOf } from '@axe/domain/rules5e/casting-aside';
import { bestPlan, temperOf } from '@axe/domain/rules5e/choose';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { bring, hurt } from '@axe/domain/rules5e/harm';
import { clearAfterFight } from '@axe/domain/rules5e/resting';
import { RULES_EDITIONS } from '@axe/domain/rules5e/rules-data';
import { countStoppedTurn, hasTurnInStoppedTime, minglesWithTime, stopTime } from '@axe/domain/rules5e/stopped-time';
import { beginTurn, goOnInStoppedTime } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const KEY = 'action/spell/time-stop/9';

/** One who stops time, with what else it casts, a friend beside it and a foe some way off. */
function fight(spells: Record<string, number> = {}, edition: Battle['edition'] = '5.2.1') {
  const battle = battleOf(
    [
      ['me', casterOf({ 'time-stop': 9, ...spells }), 5, 5],
      ['pal', dummy({ hp: 40 }), 6, 5],
      ['foe', dummy({ hp: 200 }), 12, 5],
    ],
    { edition }
  );
  battle.turn = 'me';
  battle.round = 1;
  const me = fighterIn(battle, 'me');
  return { battle, me, pal: fighterIn(battle, 'pal'), foe: fighterIn(battle, 'foe') };
}

const wrought = (beats: readonly Beat[]) => beats.flatMap((beat) => (beat.is === 'works' ? [beat.wrought] : []));

/** Has one who has turns in a row go through all of them, and gives back how many there were. */
function turnsOf(battle: Battle, me: Fighter): number {
  let turns = 0;
  for (; hasTurnInStoppedTime(me); turns++) goOnInStoppedTime(battle, me, rolls());
  return turns;
}

describe('time stopped by a spell', () => {
  it.each(RULES_EDITIONS)('gives its caster 1d4 + 1 turns in a row after this one by the rules of %s', (edition) => {
    for (const [face, turns] of [
      [1, 2],
      [4, 5],
    ]) {
      const { battle, me } = fight({}, edition);
      const beats = doByHand(battle, me, { key: KEY }, rolls([face, 4]))!;
      expect(wrought(beats)).toEqual([{ is: 'stopped', turns }]);
      expect(turnsOf(battle, me)).toBe(turns);
    }
  });

  it('gives a whole turn each time, with an action and its feet, and tells how many are left', () => {
    const { battle, me } = fight();
    doByHand(battle, me, { key: KEY }, rolls([1, 4]));
    expect(me.spent.action).toBe(true);
    const beats = goOnInStoppedTime(battle, me, rolls());
    expect(wrought(beats)).toEqual([{ is: 'stillStopped', turns: 1 }]);
    expect([me.spent.action === true, me.spent.feet]).toEqual([false, 0]);
  });

  it('lets nobody else react, and has nothing on them wear off by the turns it gives', () => {
    const { battle, me, pal, foe } = fight();
    bring(battle, foe, { is: 'poisoned', until: 'sourceStart' }, { name: 'x', by: 'me' });
    for (const one of [me, foe]) one.effects.push({ name: 'y', from: 'me', condition: 'deafened', turns: 1 });
    expect([canReact(pal), canReact(foe)]).toEqual([true, true]);
    stopTime(battle, me, 'time-stop', rolls([1, 4]));
    expect([canReact(me), canReact(pal), canReact(foe)]).toEqual([true, false, false]);
    goOnInStoppedTime(battle, me, rolls());
    expect(hasCondition(foe, 'poisoned')).toBe(true);
    expect([me, foe].map((one) => hasCondition(one, 'deafened'))).toEqual([false, true]);
  });

  it('goes on again as soon as anything done in it touches somebody else, but not for what is done to itself', () => {
    const { battle, me, foe } = fight({ 'fire-bolt': 0, 'mage-armor': 1 });
    stopTime(battle, me, 'time-stop', rolls());
    beginTurn(battle, me, rolls());
    const armed = doByHand(battle, me, { key: 'action/spell/mage-armor/1', targets: ['me'] }, rolls())!;
    expect([minglesWithTime(battle, me, armed), foe.frozen]).toEqual([[], true]);
    beginTurn(battle, me, rolls());
    const struck = doByHand(battle, me, { key: 'action/spell/fire-bolt/0', targets: ['foe'] }, rolls([2, 20]))!;
    expect(wrought(minglesWithTime(battle, me, struck))).toEqual([{ is: 'resumed' }]);
    expect([hasTurnInStoppedTime(me), foe.frozen, canReact(foe)]).toEqual([false, undefined, true]);
  });

  it('goes on again once its caster is more than 1,000 feet from where it stopped it', () => {
    const battle = battleOf(
      [
        ['me', casterOf({ 'time-stop': 9 }), 0, 0],
        ['foe', dummy(), 5, 1],
      ],
      { ground: openGround(210, 2) }
    );
    const me = fighterIn(battle, 'me');
    stopTime(battle, me, 'time-stop', rolls());
    me.at = 200;
    expect(minglesWithTime(battle, me, [])).toEqual([]);
    me.at = 201;
    expect(wrought(minglesWithTime(battle, me, []))).toEqual([{ is: 'resumed' }]);
  });

  it('gives no more turns to one brought down, and is over with the fight', () => {
    const { battle, me, foe } = fight();
    stopTime(battle, me, 'time-stop', rolls());
    hurt(battle, me, [{ type: 'fire', amount: me.hp }], { name: 'x' }, rolls());
    expect(hasTurnInStoppedTime(me)).toBe(false);
    clearAfterFight(battle.fighters);
    expect([me.stopsTime, foe.frozen]).toEqual([undefined, undefined]);
  });

  it('is of use in a fight alone, and not again while time stands still', () => {
    const { battle, me } = fight();
    const isReady = () => handUsesOf(battle, me).find(({ key }) => key === KEY)?.isReady ?? false;
    expect(isReady()).toBe(true);
    stopTime(battle, me, 'time-stop', rolls());
    expect(isReady()).toBe(false);
    const calm = fight();
    calm.battle.turn = '';
    expect(asideUsesOf(calm.battle, calm.me).some(({ name, isReady: ready }) => name === 'time-stop' && ready)).toBe(
      false
    );
  });
});

describe('one left to itself that can stop time', () => {
  const spellIn = (battle: Battle, me: Fighter) => bestPlan(battle, me, 'action', 30, temperOf(me))?.use.cast?.spell.id;

  it('stops it where it has something to do for itself meanwhile, and not where it has nothing', () => {
    const rich = fight({ 'fire-bolt': 0, 'mirror-image': 2, 'mage-armor': 1 });
    expect(spellIn(rich.battle, rich.me)).toBe('time-stop');
    const poor = fight({ 'fire-bolt': 0 });
    expect(spellIn(poor.battle, poor.me)).toBe('fire-bolt');
  });

  it('does what is about itself alone till the last of its turns, and goes at its foes in that one', () => {
    const { battle, me } = fight({ 'fire-bolt': 0, 'mirror-image': 2 });
    stopTime(battle, me, 'time-stop', rolls([1, 4]));
    beginTurn(battle, me, rolls());
    countStoppedTurn(me);
    expect(spellIn(battle, me)).toBe('mirror-image');
    countStoppedTurn(me);
    expect(hasTurnInStoppedTime(me)).toBe(false);
    battle.fighters.find(({ id }) => id === 'me')!.effects.push({ name: 'mirror-image', from: 'me' });
    expect(spellIn(battle, me)).toBe('fire-bolt');
  });
});
