import { seeToAfter, seeToDying } from '@axe/domain/rules5e/aftermath';
import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import { bring, hurt } from '@axe/domain/rules5e/harm';
import { isKnockedOut } from '@axe/domain/rules5e/knocked-out';
import { OUT_COLD } from '@axe/domain/rules5e/knocking-out';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { ONE, TWENTY, under } from '@axe/testing/rules5e-met';

/** A fire on somebody that deals a d4 each time its turn begins, and that any who reaches it puts out with no check. */
const FIRE = (): EffectOn => ({
  name: 'Fire',
  from: 'foe',
  festers: { damage: [{ dice: '1d4', type: 'fire' }], kind: 'fire', tended: { how: 'douse', others: true } },
});

/** Being held by something a save at the end of each turn ends. */
const HELD = (dc = 10): EffectOn => ({
  name: 'Claws',
  from: 'foe',
  condition: 'paralyzed',
  turns: 10,
  save: { ability: 'con', dc },
});

/** A fight won by three of a party, the last foe of which fell in the turn of `a`. */
function won(places: { a?: number; b?: number; c?: number } = {}, hp = 20): Battle {
  const battle = battleOf([
    ['foe', dummy(), 1, 1],
    ['a', dummy({ hp }), places.a ?? 5, 5],
    ['b', dummy({ hp }), places.b ?? 6, 5],
    ['c', dummy({ hp }), places.c ?? 7, 5],
  ]);
  Object.assign(fighterIn(battle, 'foe'), { hp: 0, dead: true });
  battle.turn = 'a';
  return battle;
}

function on(battle: Battle, id: string, ...effects: EffectOn[]): Fighter {
  const fighter = fighterIn(battle, id);
  fighter.effects.push(...effects);
  return fighter;
}

/** One of the party that lies dying, a blow from a foe having brought it down. */
function fallen(battle: Battle, id: string): Fighter {
  const fighter = fighterIn(battle, id);
  hurt(battle, fighter, [{ type: 'slashing', amount: fighter.hp }], { by: 'foe', name: 'Claws' }, rolls());
  return fighter;
}

const checksOf = (beats: readonly Beat[]): unknown[] =>
  beats.flatMap((beat) => (beat.is === 'save' && beat.check ? [[beat.who, beat.made]] : []));

const kinds = (beats: readonly Beat[], who: string): string[] =>
  beats.flatMap((one) => (one.who === who ? one.is : []));

describe('a party seeing to itself after a fight', () => {
  it('has nothing to see to where nothing goes on, however long what is on it lasts', () => {
    const battle = won();
    on(battle, 'a', { name: 'bless', from: 'a', boon: { rolls: '+1d4' }, turns: 7, held: true, until: 'spell' });
    on(battle, 'b', {
      name: 'Dread',
      from: 'foe',
      condition: 'frightened',
      save: { ability: 'wis', dc: 10, unseen: true },
    });
    expect(seeToAfter(battle, rolls())).toEqual({ beats: [], rounds: 0 });
    expect(fighterIn(battle, 'a').effects[0].turns).toBe(7);
  });

  it('saves against what holds it at the end of each of its turns till it is free', () => {
    const battle = won();
    const b = on(battle, 'b', HELD());
    const { beats, rounds } = seeToAfter(battle, rolls(ONE, ONE, TWENTY));
    expect(kinds(beats, 'b')).toEqual(['save', 'save', 'save', 'condition']);
    expect(rounds).toBe(3);
    expect(under(b)).toEqual([]);
  });

  it('ends the turn the fight ended in first, with the save that asks for', () => {
    const battle = won();
    on(battle, 'a', HELD());
    const { beats, rounds } = seeToAfter(battle, rolls(TWENTY));
    expect(kinds(beats, 'a')).toEqual(['save', 'condition']);
    expect(rounds).toBe(0);
  });

  it('has whoever stands by put out a fire on another before it burns that one any more', () => {
    const battle = won();
    const c = on(battle, 'c', FIRE());
    const { beats } = seeToAfter(battle, rolls());
    expect(beats.find(({ is }) => is === 'use')).toMatchObject({ who: 'b', name: 'Tend', targets: ['c'] });
    expect(kinds(beats, 'c')).toEqual(['festers']);
    expect(c.hp).toBe(20);
  });

  it('has one with nobody else about put out the fire on itself', () => {
    const battle = won();
    for (const id of ['a', 'c']) fighterIn(battle, id).dead = true;
    const b = on(battle, 'b', FIRE());
    const { beats } = seeToAfter(battle, rolls([2, 4]));
    expect(kinds(beats, 'b')).toEqual(['hurt', 'use', 'festers']);
    expect(b.hp).toBe(18);
  });

  it('has them walk over first, as far as they get in so many rounds, and stand where they stood after it', () => {
    const battle = won({ a: 1, b: 2, c: 19 });
    const c = on(battle, 'c', FIRE());
    c.effects.push({ name: 'x', from: 'foe', condition: 'paralyzed', until: 'cured' });
    const { rounds } = seeToAfter(battle, rolls([1, 4], [1, 4], [1, 4]));
    expect(rounds).toBe(3);
    expect(c.hp).toBe(18);
    expect(fighterIn(battle, 'b').at % 20).toBe(2);
  });

  it('gets to nobody through a wall', () => {
    const battle = won({ a: 1, b: 5, c: 7 }, 6);
    for (let row = 0; row < 20; row++) battle.ground.cells[row * 20 + 6] = GROUND.solid | GROUND.opaque;
    const c = on(battle, 'c', FIRE(), { name: 'x', from: 'foe', condition: 'paralyzed', until: 'cured' });
    seeToAfter(battle, rolls([4, 4], [4, 4], [4, 4], [4, 4], [4, 4]));
    expect(c.dead).toBe(true);
  });

  it('sees to those worst off first, one who has fallen before any who stands', () => {
    const battle = won();
    on(battle, 'b', FIRE());
    const c = on(battle, 'c', FIRE());
    c.hp = 0;
    const a = fighterIn(battle, 'a');
    a.effects.push({ name: 'x', from: 'foe', condition: 'paralyzed', until: 'cured' });
    const { beats } = seeToAfter(battle, rolls([2, 4], [2, 4]));
    expect(beats.flatMap((one) => (one.is === 'use' ? [[one.who, one.targets]] : []))[0]).toEqual(['b', ['c']]);
    expect(c.dead).toBeFalsy();
  });

  it('has whoever stands by see to one who lies dying, over and over till that comes to something', () => {
    const battle = won();
    const c = fallen(battle, 'c');
    const { beats, rounds } = seeToAfter(battle, rolls([5, 20], [6, 20], [12, 20]));
    expect(checksOf(beats)).toEqual([
      ['b', false],
      ['a', true],
    ]);
    expect(kinds(beats, 'c')).toEqual(['deathSave', 'steady']);
    expect([c.steady, c.dead, c.hp, rounds]).toEqual([true, undefined, 0, 1]);
  });

  it('has one who lies dying go on with its death saves where nobody gets to it', () => {
    const battle = won();
    for (const id of ['a', 'b']) on(battle, id, { name: 'x', from: 'foe', condition: 'paralyzed', until: 'cured' });
    const c = fallen(battle, 'c');
    const { beats } = seeToAfter(battle, rolls([12, 20], [2, 20], [12, 20], [2, 20], [2, 20]));
    expect(kinds(beats, 'c')).toEqual(['deathSave', 'deathSave', 'deathSave', 'deathSave', 'deathSave', 'dead']);
    expect(c.dead).toBe(true);
  });

  it('has one who lies dying get up by itself with a twenty', () => {
    const battle = won();
    for (const id of ['a', 'b']) fighterIn(battle, id).dead = true;
    const c = fallen(battle, 'c');
    seeToAfter(battle, rolls(TWENTY));
    expect([c.hp, c.steady, c.dead]).toEqual([1, undefined, undefined]);
  });

  it('is over with those who lie steady as it is', () => {
    const battle = won();
    fallen(battle, 'c').steady = true;
    expect(seeToAfter(battle, rolls())).toEqual({ beats: [], rounds: 0 });
  });

  it('brings one round that was knocked out', () => {
    const battle = won();
    const c = fighterIn(battle, 'c');
    c.hp = 1;
    bring(battle, c, OUT_COLD.given, { name: OUT_COLD.name, by: 'foe' });
    const { beats } = seeToAfter(battle, rolls([2, 20], [12, 20]));
    expect(checksOf(beats)).toEqual([
      ['b', false],
      ['a', true],
    ]);
    expect(isKnockedOut(c)).toBe(false);
  });

  it('wakes whoever sleeps, where one of them is there to do it', () => {
    const asleep = (): EffectOn => ({ name: 'Sleep', from: 'foe', condition: 'unconscious', shaken: true, turns: 100 });
    const battle = won();
    const c = on(battle, 'c', asleep());
    const { beats } = seeToAfter(battle, rolls());
    expect(beats.find(({ is }) => is === 'use')).toMatchObject({ who: 'b', name: 'Rouse', targets: ['c'] });
    expect(under(c)).toEqual([]);

    const all = won();
    for (const id of ['a', 'b', 'c']) on(all, id, asleep());
    expect(seeToAfter(all, rolls())).toEqual({ beats: [], rounds: 0 });
  });

  it('comes to an end after a hundred rounds with what goes on all the same', () => {
    const battle = won();
    on(battle, 'b', { ...HELD(99), turns: undefined });
    expect(seeToAfter(battle, () => 0.5).rounds).toBe(100);
  });

  it('leaves behind what a spell keeps up, which lasts on, but for what a dead one concentrated on', () => {
    const battle = won();
    const lying = { spell: 'grease', from: 'foe', cells: [1], turns: 9 } as Battle['standing'][number];
    battle.standing.push(lying, { ...lying, spell: 'web', held: true });
    seeToAfter(battle, rolls());
    expect(battle.standing).toMatchObject([{ spell: 'grease', turns: 9 }]);
  });

  it('counts what one who fell brought by the turns that one would have had', () => {
    const battle = won();
    on(battle, 'b', HELD(), { name: 'Weak', from: 'foe', condition: 'poisoned', turns: 3 });
    seeToAfter(battle, rolls(ONE, ONE, TWENTY));
    expect(fighterIn(battle, 'b').effects.map(({ name, turns }) => [name, turns])).toEqual([['Weak', 1]]);
  });
});

describe('a party seeing to those who lie dying with no fight on', () => {
  const idle = (): Battle => {
    const battle = won();
    battle.turn = '';
    return battle;
  };

  it('has nothing to see to where nobody is dying, whatever else is on them', () => {
    const battle = idle();
    on(battle, 'b', FIRE());
    fallen(battle, 'c').steady = true;
    expect(seeToDying(battle, rolls())).toEqual({ beats: [], rounds: 0 });
  });

  it('has the rest see to one who does till it does no more, foes being none of theirs', () => {
    const battle = idle();
    const c = fallen(battle, 'c');
    const { beats, rounds } = seeToDying(battle, rolls([5, 20], [12, 20]));
    expect(checksOf(beats)).toEqual([
      ['a', false],
      ['b', true],
    ]);
    expect([c.steady, rounds, fighterIn(battle, 'foe').dead]).toEqual([true, 1, true]);
  });

  it('leaves one nobody is with to its death saves', () => {
    const battle = idle();
    for (const id of ['a', 'b']) fighterIn(battle, id).dead = true;
    const c = fallen(battle, 'c');
    const { rounds } = seeToDying(battle, rolls([12, 20], [12, 20], [12, 20]));
    expect([c.steady, c.saved, rounds]).toEqual([true, undefined, 3]);
  });
});
