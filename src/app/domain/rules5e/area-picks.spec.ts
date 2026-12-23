import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { areaPickOf, pickedIn, type Use } from '@axe/domain/rules5e/blows';
import { bestAim, likeliestPicks, temperOf } from '@axe/domain/rules5e/choose';
import { stopHolding } from '@axe/domain/rules5e/conditions';
import { doByHand, takenBy, takenIn } from '@axe/domain/rules5e/hand';
import type { Creature, CreatureTrait, RulesEdition, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { kegAt } from '@axe/domain/rules5e/snares';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const SCULPT: CreatureTrait = { name: 'Sculpt Spells', text: '', does: 'sculptSpells' };

/** One who casts the spells given, with slots of every level, and whatever else of a creature is given. */
function caster(edition: RulesEdition, ids: readonly string[], over: Partial<Creature> = {}): Creature {
  const spells: SpellsAction = {
    kind: 'spells',
    name: 'Spellcasting',
    text: '',
    ability: 'int',
    dc: 13,
    bonus: 5,
    spells: ids.map((spell) => ({ spell, slot: rulesShelf(edition).spellOf(spell)!.level })),
    slots: Object.fromEntries(Array.from({ length: 9 }, (_, at) => [at + 1, 4])),
  };
  return dummy({ scores: [10, 10, 10, 16, 10, 10], actions: [...dummy().actions!, spells], ...over });
}

/** A caster far off, and five friends of its and two foes packed together around the cell an area is put at. */
function crowd(edition: RulesEdition, spell: string, over: Partial<Creature> = {}) {
  const stout = dummy({ hp: 200 });
  const near = ['a1', 'a2', 'a3', 'a4', 'a5', 'foe1', 'foe2'].map(
    (id, nth) => [id, stout, 9 + (nth % 3), 9 + Math.floor(nth / 3)] as const
  );
  const battle = battleOf([['me', caster(edition, [spell], over), 2, 2], ...near], { edition });
  return { battle, me: fighterIn(battle, 'me') };
}

const AT = 10 * 20 + 10;
const hurt = (battle: Battle): string[] => battle.fighters.filter((one) => one.hp < one.maxHp).map((one) => one.id);
const slowed = (battle: Battle): string[] =>
  battle.fighters.filter((one) => one.effects.some(({ name }) => name === 'slow')).map((one) => one.id);
const useOf = (battle: Battle, id: string, level: number): Use =>
  usesOf(battle, fighterIn(battle, 'me'), 'action').find(({ cast }) => cast?.spell.id === id && cast.level === level)!;

describe('picking among those an area catches', () => {
  it('lets the caster of an evocation who sculpts it spare one more than its level of the others it sees', () => {
    const { battle, me } = crowd('5.1', 'fireball', { traits: [SCULPT] });
    expect([areaPickOf(me, useOf(battle, 'fireball', 3)), areaPickOf(me, useOf(battle, 'fireball', 5))]).toEqual([
      { by: 'spare', most: 4 },
      { by: 'spare', most: 6 },
    ]);
    doByHand(battle, me, { key: 'action/spell/fireball/3', at: AT }, rolls());
    expect(hurt(battle)).toEqual(['a5', 'foe1', 'foe2']);
  });

  it('spares those named, a foe as well as a friend, and none the caster does not see, nor the caster', () => {
    const { battle, me } = crowd('5.2.1', 'fireball', { traits: [SCULPT] });
    fighterIn(battle, 'a2').effects.push({ name: 'Invisibility', from: 'a2', condition: 'invisible' });
    me.at = 8 * 20 + 9;
    const spared = ['a2', 'me', 'foe1', 'a5', 'a1', 'a3'];
    doByHand(battle, me, { key: 'action/spell/fireball/3', at: AT, spared }, rolls());
    expect(hurt(battle)).toEqual(['me', 'a2', 'a4', 'foe2']);
  });

  it('takes in none but those its caster names of a spell of the caster’s choice, a friend as well, or else its foes', () => {
    const named = crowd('5.1', 'slow');
    doByHand(named.battle, named.me, { key: 'action/spell/slow/3', at: AT, targets: ['a1', 'foe2'] }, rolls());
    const unnamed = crowd('5.2.1', 'slow');
    doByHand(unnamed.battle, unnamed.me, { key: 'action/spell/slow/3', at: AT }, rolls());
    expect([slowed(named.battle), slowed(unnamed.battle)]).toEqual([
      ['a1', 'foe2'],
      ['foe1', 'foe2'],
    ]);
  });

  it('keeps the first named of those over how many a spell lets its caster pick', () => {
    const { battle, me } = crowd('5.1', 'slow');
    const caught = battle.fighters.filter((one) => one.id !== 'me');
    const pick = { by: 'choose', most: 2 } as const;
    const picked = pickedIn(battle, me, pick, caught, { targets: ['foe2', 'a3', 'foe1'] });
    expect(picked.map((one) => one.id)).toEqual(['foe2', 'a3']);
  });

  it('has a caster spare its friends and pick its foes, and a hand begin from what it would pick', () => {
    const sculpted = crowd('5.1', 'fireball', { traits: [SCULPT] });
    const use = usesOf(sculpted.battle, sculpted.me, 'action').find(({ cast }) => cast?.spell.id === 'fireball')!;
    const { aim } = bestAim(sculpted.battle, sculpted.me, use, temperOf(sculpted.me));
    const cast = useOf(sculpted.battle, 'fireball', 3);
    expect([aim.targets, aim.spared?.length, aim.spared?.every((id) => id.startsWith('a'))]).toEqual([
      ['foe1', 'foe2'],
      3,
      true,
    ]);
    expect(likeliestPicks(sculpted.battle, sculpted.me, cast, [AT])?.filter((id) => id.startsWith('a'))).toHaveLength(
      1
    );
    const chosen = crowd('5.2.1', 'slow');
    expect(likeliestPicks(chosen.battle, chosen.me, useOf(chosen.battle, 'slow', 3), [AT])).toEqual(['foe1', 'foe2']);
    const plain = crowd('5.1', 'fireball');
    expect(likeliestPicks(plain.battle, plain.me, useOf(plain.battle, 'fireball', 3), [AT])).toBeNull();
  });

  it('tells whom an order takes in of those its area catches, as it picks them', () => {
    const chosen = crowd('5.1', 'slow');
    const slow = { key: 'action/spell/slow/3', targets: ['foe2', 'a4'] };
    const sculpted = crowd('5.1', 'fireball', { traits: [SCULPT] });
    const fireball = { key: 'action/spell/fireball/3', spared: ['a1', 'foe1'] };
    const plain = crowd('5.1', 'fireball');
    expect([
      takenIn(chosen.battle, chosen.me, slow, AT),
      takenIn(sculpted.battle, sculpted.me, fireball, AT),
      takenIn(plain.battle, plain.me, fireball, AT),
      takenIn(plain.battle, plain.me, fireball, -1),
    ]).toEqual([['a4', 'foe2'], ['a2', 'a3', 'a4', 'a5', 'foe2'], ['a1', 'a2', 'a3', 'a4', 'a5', 'foe1', 'foe2'], []]);
  });

  it('tells what an area would take in as its caster picks, and how the caster picks, for a hand to show', () => {
    const { battle, me } = crowd('5.1', 'slow');
    const taken = takenBy(battle, me, 'action/spell/slow/3', AT)!;
    expect(taken.pick).toEqual({ by: 'choose', most: 6 });
    expect(taken.caught.map(({ who, isFriend, isPicked }) => [who, isFriend, isPicked])).toEqual([
      ['a1', true, false],
      ['a2', true, false],
      ['a3', true, false],
      ['a4', true, false],
      ['a5', true, false],
      ['foe1', false, true],
      ['foe2', false, true],
    ]);
  });

  it('lets a sculptor pick from no area but that of an evocation asking saves', () => {
    const { battle, me } = crowd('5.1', 'darkness', { traits: [SCULPT] });
    const other = crowd('5.1', 'hypnotic-pattern', { traits: [SCULPT] });
    expect([
      areaPickOf(me, useOf(battle, 'darkness', 2)),
      areaPickOf(other.me, useOf(other.battle, 'hypnotic-pattern', 3)),
    ]).toEqual([null, null]);
  });

  it('has a sculptor spare first the friends it would harm the most', () => {
    const { battle, me } = crowd('5.2.1', 'fireball', { traits: [SCULPT] });
    fighterIn(battle, 'a1').creature = { ...fighterIn(battle, 'a1').creature, vulnerable: ['fire'] };
    const picks = likeliestPicks(battle, me, useOf(battle, 'fireball', 3), [AT])!;
    expect([picks.includes('a1'), picks.filter((id) => id.startsWith('a')).length]).toEqual([false, 1]);
  });

  it('has a sculptor spare some from an evocation that stays for as long as it does, and none that is not of its own', () => {
    const { battle, me } = crowd('5.1', 'sunbeam', { traits: [SCULPT] });
    const cast = useOf(battle, 'sunbeam', 6);
    const harmed = (beats: readonly Beat[]) => beats.flatMap((beat) => (beat.is === 'hurt' ? [beat.who] : [])).sort();
    const at = AT - 1;
    me.at = 2 * 20 + 9;
    const first = doByHand(battle, me, { key: 'action/spell/sunbeam/6', at }, rolls())!;
    me.spent.action = false;
    const again = usesOf(battle, me, 'action').find(({ standing }) => standing)!;
    expect([areaPickOf(me, cast), areaPickOf(me, again)]).toEqual([null, null]);
    const spared = battle.fighters.filter(({ effects }) => effects.some(({ boon }) => boon?.meets?.how === 'spared'));
    expect(spared.map(({ id }) => id).sort()).toEqual(['a1', 'a2', 'a3', 'a4', 'a5']);
    const second = perform(battle, me, again, { at }, rolls());
    expect([harmed(first), harmed(second)]).toEqual([['foe2'], ['foe2']]);
    stopHolding(battle, me);
    expect(battle.fighters.some(({ effects }) => effects.some(({ boon }) => boon?.meets))).toBe(false);
  });

  it('tells of whom an area catches those its caster may pick, not itself nor those a keg it sets off catches', () => {
    const { battle, me } = crowd('5.1', 'fireball', { traits: [SCULPT] });
    me.at = 8 * 20 + 9;
    fighterIn(battle, 'a5').at = 10 * 20 + 15;
    battle.snares = [kegAt('k0', 10 * 20 + 13, 0)];
    const taken = takenBy(battle, me, 'action/spell/fireball/3', AT)!;
    const told = new Map(taken.caught.map(({ who, isPicked }) => [who, isPicked]));
    expect([told.has('me'), told.get('me'), told.has('a5'), told.get('a5'), typeof told.get('a1')]).toEqual([
      true,
      undefined,
      true,
      undefined,
      'boolean',
    ]);
  });
});
