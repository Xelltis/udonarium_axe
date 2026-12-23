import { PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { canWield } from '@axe/domain/rules5e/grappling';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { takesAs } from '@axe/domain/rules5e/harm';
import { getOn } from '@axe/domain/rules5e/riding';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { armedHero, blowOf, dueling } from '@axe/testing/rules5e-weapons';

const COLS = 20;
const on = (col: number, row = 5): number => row * COLS + col;
const BOTH = ['5.1', '5.2.1'] as const;

/** A caster on a horse of its own calling, both short of hit points, in its turn. */
function onSteed(edition: RulesEdition, spells: Record<string, number>, isOwn = true): Battle {
  const battle = battleOf(
    [
      ['me', casterOf(spells, { hp: 60 }), 5, 5],
      ['horse', rulesShelf(edition).monster('warhorse'), 6, 5],
      ['foe', dummy(), 17, 5],
    ],
    { edition }
  );
  const [me, mount] = [fighterIn(battle, 'me'), fighterIn(battle, 'horse')];
  [me.hp, mount.hp] = [5, 5];
  if (isOwn) mount.effects.push({ name: 'find-steed', from: 'me', binds: true });
  beginTurn(battle, me, rolls());
  getOn(battle, me, mount, true, rolls());
  me.spent = freshTurn();
  return battle;
}

function casts(battle: Battle, spell: string, order: { targets?: string[]; at?: number } = {}): Beat[] | null {
  const me = fighterIn(battle, 'me');
  const use = handUsesOf(battle, me).find(({ name, isReady }) => name === spell && isReady);
  return doByHand(battle, me, { key: use!.key, ...order }, rolls());
}

const [ME, HORSE] = ['me', 'horse'];
const hpOf = (battle: Battle): number[] => [ME, HORSE].map((id) => fighterIn(battle, id).hp);
const isUnder = (battle: Battle, spell: string): boolean[] =>
  [ME, HORSE].map((id) => fighterIn(battle, id).effects.some(({ name, binds }) => name === spell && !binds));

describe('a spell cast on oneself alone on the back of a steed called by the older rules', () => {
  it('goes to the steed as well, whether it is told to go to its caster or may go to nobody else', () => {
    const cured = onSteed('5.1', { 'cure-wounds': 1 });
    casts(cured, 'cure-wounds', { targets: ['me'] });
    expect(hpOf(cured).every((hp) => hp > 5)).toBe(true);
    const favoured = onSteed('5.1', { 'divine-favor': 1 });
    casts(favoured, 'divine-favor');
    expect(isUnder(favoured, 'divine-favor')).toEqual([true, true]);
  });

  it('takes the two of them along where it has one be somewhere else, if there is room for the steed', () => {
    const battle = onSteed('5.1', { 'misty-step': 2 });
    casts(battle, 'misty-step', { at: on(10) });
    const [me, horse] = [fighterIn(battle, 'me'), fighterIn(battle, 'horse')];
    expect([me.at, horse.at, me.riding?.on]).toEqual([on(10), on(10), 'horse']);
    const tight = onSteed('5.1', { 'misty-step': 2 });
    fighterIn(tight, 'foe').at = on(11);
    casts(tight, 'misty-step', { at: on(10) });
    expect([fighterIn(tight, 'me').at, fighterIn(tight, 'horse').at]).toEqual([on(10), on(6)]);
    expect(fighterIn(tight, 'me').riding).toBeUndefined();
  });

  it('is its caster’s to say, where that one is asked', () => {
    const at = (pick: string): boolean[] => {
      const { battle, asked } = askedThrough(
        () => onSteed('5.1', { 'divine-favor': 1 }),
        (one) => casts(one, 'divine-favor'),
        rolls(),
        [pick]
      );
      expect(asked.map(({ about }) => about.is)).toEqual(['steed']);
      return isUnder(battle, 'divine-favor');
    };
    expect(at('share')).toEqual([true, true]);
    expect(at(PASS)).toEqual([true, false]);
  });

  it('goes to nobody else where it is cast on another, the steed is not one’s own, or by the newer rules', () => {
    const other = onSteed('5.1', { 'cure-wounds': 1 });
    fighterIn(other, 'foe').side = 'party';
    fighterIn(other, 'foe').at = on(5, 6);
    fighterIn(other, 'foe').hp = 1;
    casts(other, 'cure-wounds', { targets: ['foe'] });
    expect(hpOf(other)).toEqual([5, 5]);
    const strange = onSteed('5.1', { 'cure-wounds': 1 }, false);
    casts(strange, 'cure-wounds', { targets: ['me'] });
    expect(hpOf(strange)[1]).toBe(5);
    fighterIn(strange, 'horse').effects.push({ name: 'find-steed', from: 'foe', binds: true });
    fighterIn(strange, 'me').spent = freshTurn();
    casts(strange, 'cure-wounds', { targets: ['me'] });
    expect(hpOf(strange)[1]).toBe(5);
    const newer = onSteed('5.2.1', { 'cure-wounds': 1 });
    casts(newer, 'cure-wounds', { targets: ['me'] });
    expect(hpOf(newer)[1]).toBe(5);
  });
});

describe.each(BOTH)('what riding gives, by the rules of %s', (edition) => {
  function onNightmare(): { battle: Battle; me: Fighter; mount: Fighter } {
    const battle = battleOf(
      [
        ['me', dummy(), 5, 5],
        ['horse', rulesShelf(edition).monster('nightmare'), 6, 5],
        ['foe', dummy(), 17, 5],
      ],
      { edition }
    );
    const [me, mount] = [fighterIn(battle, 'me'), fighterIn(battle, 'horse')];
    mount.clad = ['saddle-exotic'];
    beginTurn(battle, me, rolls());
    return { battle, me, mount };
  }

  it('has half the fire go past whoever is on a nightmare, for as long as they are and it is up', () => {
    const { battle, me, mount } = onNightmare();
    const share = (): number => takesAs(me, 'fire', true, { battle });
    expect(share()).toBe(1);
    getOn(battle, me, mount, false, rolls());
    expect(me.riding?.on).toBe('horse');
    expect(share()).toBe(0.5);
    mount.hp = 0;
    expect(share()).toBe(1);
  });

  it('has a lance be struck with in one hand, beside a shield', () => {
    const hero = armedHero('fighter', edition, [{ of: 'lance', count: 1 }], { shield: true, level: 3 });
    const { battle, me } = dueling(hero, edition, 2);
    battle.fighters.push({ ...fighterIn(onNightmare().battle, 'horse'), at: on(5, 6) });
    const lance = blowOf(me.creature, 'Lance');
    expect(canWield(battle, me, lance)).toBe(false);
    getOn(battle, me, fighterIn(battle, 'horse'), false, rolls());
    expect(me.riding?.on).toBe('horse');
    expect(canWield(battle, me, lance)).toBe(true);
  });
});
