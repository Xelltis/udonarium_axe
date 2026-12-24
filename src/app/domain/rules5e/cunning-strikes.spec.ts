import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { isUp } from '@axe/domain/rules5e/battle';
import { strike } from '@axe/domain/rules5e/blows';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { WITHDRAW } from '@axe/domain/rules5e/cunning-strikes';
import { hurt } from '@axe/domain/rules5e/harm';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { type Faced, facing, handDoes, heroOf, offered } from '@axe/testing/rules5e-adventurers';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { dealtTo, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const SNEAK = 'Sneak Attack';
const HIT: [number, number] = [15, 20];
const SIX: [number, number] = [6, 6];
const FAILED: [number, number] = [1, 20];
const MADE: [number, number] = [20, 20];

const rogue = (level: number, edition: RulesEdition = '5.2.1'): Creature => ({
  ...heroOf('rogue', level, edition, { people: 'dwarf' }),
  bonus: heroOf('rogue', level, edition).bonus?.filter(({ name }) => name === WITHDRAW),
});

/** A rogue of a level beside a foe with a friend of its on the far side, whose blow lands with the shortsword. */
function faced(level: number, foe: Partial<Creature> = {}): Faced {
  const at = facing(rogue(level), '5.2.1', foe);
  at.friend.at = at.foe.at + 1;
  beginTurn(at.battle, at.me, rolls());
  return at;
}

/** Strikes once with a sneak attack, the picks answering all the rogue is asked once it settled to deal that. */
function struck(level: number, picks: string[], draw: Draw, foe: Partial<Creature> = {}, set?: (at: Faced) => void) {
  const { asked, ...through } = askedThrough(
    () => {
      const at = faced(level, foe);
      set?.(at);
      return at.battle;
    },
    (battle, draws) => handDoes(battle, fighterIn(battle, 'me'), 'Shortsword', { targets: ['foe'] }, draws),
    draw,
    [SNEAK, ...picks]
  );
  return { ...through, asked: asked.filter(({ options }) => options[0].id !== SNEAK) };
}

const total = (beats: readonly Beat[], who = 'foe'): number =>
  Object.values(dealtTo([...beats], who)).reduce((sum: number, one) => sum + Number(one), 0);
const foeIn = ({ battle }: { battle: Faced['battle'] }): Fighter => fighterIn(battle, 'foe');

describe('what a rogue does with a sneak attack', () => {
  it('gives up a die before any is rolled, and asks for the save once the blow is dealt', () => {
    const plain = struck(5, [], rolls(HIT, SIX, SIX, SIX, SIX));
    const poisoned = struck(5, ['poison'], rolls(HIT, SIX, SIX, SIX, FAILED));
    expect(plain.asked[0].options.map(({ id, dice }) => [id, dice])).toEqual([
      ['poison', '-1d6'],
      ['trip', '-1d6'],
      ['withdraw', '-1d6'],
    ]);
    expect(total(plain.done) - total(poisoned.done)).toBe(6);
    expect(hasCondition(foeIn(poisoned), 'poisoned')).toBe(true);
    expect(hasCondition(foeIn(plain), 'poisoned')).toBe(false);
    const kinds = poisoned.done.map(({ is }) => is);
    expect(kinds).toContain('hurt');
    expect(kinds.indexOf('save')).toBeGreaterThan(kinds.indexOf('hurt'));
  });

  it('has the poison made to go by a save at the end of each turn of the one it is in', () => {
    const { battle } = struck(5, ['poison'], rolls(HIT, SIX, SIX, SIX, FAILED));
    const foe = fighterIn(battle, 'foe');
    battle.asking = undefined;
    battle.turn = 'foe';
    endTurn(battle, foe, rolls(FAILED));
    expect(hasCondition(foe, 'poisoned')).toBe(true);
    endTurn(battle, foe, rolls(MADE));
    expect(hasCondition(foe, 'poisoned')).toBe(false);
  });

  it('trips nobody larger than large, and has the difficulty of dexterity', () => {
    const giant = struck(5, [], rolls(HIT), { size: 'huge' });
    expect(giant.asked[0].options.map(({ id }) => id)).toEqual(['poison', 'withdraw']);
    const { done, battle } = struck(5, ['trip'], rolls(HIT, SIX, SIX, SIX, FAILED));
    const dc = 8 + 3 + Math.floor(((heroOf('rogue', 5).scores?.[1] ?? 10) - 10) / 2);
    expect(done.find((one) => one.is === 'save')).toMatchObject({ ability: 'dex', dc });
    expect(hasCondition(fighterIn(battle, 'foe'), 'prone')).toBe(true);
  });

  it('lets it go off right after, with nobody striking at it for that', () => {
    const { battle } = struck(5, ['withdraw'], rolls(HIT));
    const me = fighterIn(battle, 'me');
    battle.asking = undefined;
    const { feet } = me.spent;
    expect(offered(battle, me, WITHDRAW).some(({ isReady }) => isReady)).toBe(true);
    const beats = handDoes(battle, me, WITHDRAW, { at: me.at - 3 });
    expect(beats.filter(({ is }) => is === 'attack')).toEqual([]);
    expect([me.at, me.spent.dashed - (me.spent.feet - feet)]).toEqual([5 * 20 + 2, 0]);
    expect(offered(battle, me, WITHDRAW).some(({ isReady }) => isReady)).toBe(false);
  });

  it('asks it where to at once, where it struck in the turn of another', () => {
    const make = (): Battle => {
      const { battle, foe } = faced(5);
      battle.turn = foe.id;
      return battle;
    };
    const strikes = (battle: Battle, draw: Draw): Beat[] => {
      const me = fighterIn(battle, 'me');
      const sword = me.creature.actions!.find(({ name }) => name === 'Shortsword') as AttackAction;
      return strike(battle, me, sword, fighterIn(battle, 'foe'), draw);
    };
    const { asked, battle } = askedThrough(make, strikes, rolls(HIT), [SNEAK, 'withdraw', '102']);
    expect(asked.map(({ about }) => about.is)).toEqual(['struck', 'struck', 'goesOff']);
    expect(fighterIn(battle, 'me').at).toBe(102);
    const byItself = make();
    strikes(byItself, rolls(HIT));
    expect(fighterIn(byItself, 'me').at).toBe(105);
  });

  it('does two of them at once from level 11, each but once, and pays for both', () => {
    const { asked, done, battle } = struck(11, ['poison', 'trip'], rolls(HIT, SIX, SIX, SIX, SIX, SIX, FAILED, FAILED));
    expect(asked.slice(0, 3).map(({ about }) => about.is)).toEqual(['struck', 'struck']);
    expect(asked[1].options.map(({ id }) => id)).not.toContain('poison');
    expect(hasCondition(fighterIn(battle, 'foe'), 'poisoned') && hasCondition(fighterIn(battle, 'foe'), 'prone')).toBe(
      true
    );
    const plain = struck(11, [], rolls(HIT, ...Array.from({ length: 7 }, () => SIX)));
    expect(total(plain.done) - total(done)).toBe(12);
  });

  it('knocks out for six dice whoever fails, until that is hurt, and dazes for two', () => {
    const out = struck(14, ['knockOut'], rolls(HIT, SIX, SIX, FAILED));
    expect(hasCondition(foeIn(out), 'unconscious')).toBe(true);
    out.battle.asking = undefined;
    const { battle } = out;
    hurt(battle, foeIn(out), [{ type: 'fire', amount: 1 }], { by: 'me', name: 'Blow' }, rolls());
    expect(hasCondition(foeIn(out), 'unconscious')).toBe(false);
    const dazed = foeIn(struck(14, ['daze'], rolls(HIT, SIX, SIX, SIX, SIX, SIX, SIX, FAILED)));
    expect(dazed.effects.find(({ name }) => name === 'Daze')).toMatchObject({
      boon: { oneOf: 'moveActionOrBonus' },
      until: 'targetEnd',
    });
  });

  it('is not there for a blow with no sneak attack in it', () => {
    const { asked } = struck(5, [], rolls(HIT), {}, (at) => (at.friend.at = 0));
    expect(asked).toEqual([]);
  });

  it('is what one left to itself does where it is worth the dice, and not to one that falls to the blow', () => {
    const at = faced(14, { hp: 200, scores: [10, 10, 1, 10, 10, 10] });
    handDoes(at.battle, at.me, 'Shortsword', { targets: ['foe'] }, rolls(HIT, SIX, FAILED, FAILED));
    expect(hasCondition(at.foe, 'unconscious')).toBe(true);
    const weak = faced(14, { hp: 5 });
    const beats = handDoes(weak.battle, weak.me, 'Shortsword', { targets: ['foe'] }, rolls(HIT));
    expect(isUp(weak.foe)).toBe(false);
    expect(beats.filter(({ is }) => is === 'save')).toEqual([]);
  });
});

describe('a rogue that strikes and stays hidden', () => {
  const hides = (at: Faced): void => void (at.me.hidden = 20);

  it('is offered it only where it was hidden, and is hidden till the turn ends', () => {
    expect(struck(9, [], rolls(HIT)).asked[0].options.map(({ id }) => id)).not.toContain('stealth');
    const { battle } = struck(9, ['stealth'], rolls(HIT), {}, hides);
    const me = fighterIn(battle, 'me');
    battle.asking = undefined;
    expect(me.hidden).toBe(20);
    endTurn(battle, me, rolls());
    expect(me.hidden).toBeUndefined();
  });

  it('stays so where it is behind cover enough as the turn ends', () => {
    const { battle } = struck(9, ['stealth'], rolls(HIT), {}, hides);
    const me = fighterIn(battle, 'me');
    battle.asking = undefined;
    me.effects = [...me.effects, { name: 'Wall', from: 'me', boon: { cover: 5 } }];
    endTurn(battle, me, rolls());
    expect(me.hidden).toBe(20);
  });

  it('comes out of hiding by a blow it gives up no dice for', () => {
    const { battle } = struck(9, [], rolls(HIT), {}, hides);
    expect(fighterIn(battle, 'me').hidden).toBeUndefined();
  });
});
