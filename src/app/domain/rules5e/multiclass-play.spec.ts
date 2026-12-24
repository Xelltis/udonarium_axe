import { AskedNow, askingWith } from '@axe/domain/rules5e/asking';
import type { Fighter } from '@axe/domain/rules5e/battle';
import { asChosen, changeSpell, spellsAfresh } from '@axe/domain/rules5e/choosing-afresh';
import { doByHand, type HandUse, handUsesOf } from '@axe/domain/rules5e/hand';
import { hitDiceLeftOf } from '@axe/domain/rules5e/hit-dice';
import { suitsWearer } from '@axe/domain/rules5e/magic-items';
import { askedAtRest, HIT_DIE } from '@axe/domain/rules5e/rest-choices';
import { giveSlotsBack, hitDiceLeft, restLong, restShort } from '@axe/domain/rules5e/resting';
import type { RulesEdition, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { PACT_SLOTS } from '@axe/domain/rules5e/slot-keys';
import { type Faced, facing, followerOf } from '@axe/testing/rules5e-adventurers';
import { rolls } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];

const castings = ({ creature: { actions = [] } }: Fighter): SpellsAction[] =>
  actions.filter((one): one is SpellsAction => one.kind === 'spells' && one.name === 'Spellcasting');

/** One bound by a pact for three levels and a cleric for three more, in a fight. */
const bound = (edition: RulesEdition): Faced => {
  const at = facing(followerOf(edition, 'warlock', 6, { 4: 'cleric' }), edition);
  at.battle.turn = 'me';
  return at;
};

const usesOf = ({ battle, me }: Faced, spell: string): HandUse[] =>
  handUsesOf(battle, me).filter(({ sort, name }) => sort === 'spell' && name === spell);

describe.each(EDITIONS)('one bound by a pact who follows another calling, by the %s rules', (edition) => {
  it('casts out of a slot of either, each counted by itself', () => {
    const at = bound(edition);
    const uses = usesOf(at, 'cure-wounds');
    expect(uses.every(({ calling }) => calling === 'cleric')).toBe(true);
    const [byPact, byOther] = [uses.find(({ pact }) => pact)!, uses.find(({ pact, slot }) => !pact && slot === 1)!];
    expect([byPact.slot, byPact.left, byOther.left]).toEqual([2, 2, 4]);
    at.friend.hp = 1;
    expect(doByHand(at.battle, at.me, { key: byPact.key, targets: ['friend'] }, rolls())).not.toBeNull();
    expect([at.me.used[`slot:${PACT_SLOTS}/2`], at.me.used['slot:2']]).toEqual([1, undefined]);
  });

  it('has the slots of its pact alone back after a short rest', () => {
    const { me } = bound(edition);
    me.used = { 'slot:1': 2, 'slot:2': 1, [`slot:${PACT_SLOTS}/2`]: 2 };
    restShort(me, rolls());
    expect(me.used).toMatchObject({ 'slot:1': 2, 'slot:2': 1 });
    expect(me.used[`slot:${PACT_SLOTS}/2`]).toBeUndefined();
    restLong(me, edition);
    expect(Object.keys(me.used).filter((key) => key.startsWith('slot:'))).toEqual([]);
  });
});

describe('the pact of one who follows another calling besides', () => {
  it('gives back its own slots by the rite of it, and takes one of them for what it hurls through hell', () => {
    const { me } = bound('5.2.1');
    me.used = { 'slot:1': 1, 'slot:2': 2, [`slot:${PACT_SLOTS}/2`]: 2 };
    expect(giveSlotsBack(me, 0.5)).toEqual([{ level: 2, count: 1 }]);
    expect(me.used).toEqual({ 'slot:1': 1, 'slot:2': 2, [`slot:${PACT_SLOTS}/2`]: 1 });
    const hurls = followerOf('5.2.1', 'warlock', 15, { 15: 'cleric' }).bonus?.find(
      ({ name }) => name === 'Hurl Through Hell'
    );
    expect(hurls).toMatchObject({ restoredBySlot: 5, apart: PACT_SLOTS });
  });
});

describe.each(EDITIONS)('what somebody of several callings has back by a rest, by the %s rules', (edition) => {
  const fighter = (): Fighter => facing(followerOf(edition, 'fighter', 5, { 4: 'wizard' }), edition).me;

  it('are hit dice of each kind, the first of the larger, as it would rather roll them', () => {
    const at = facing(followerOf(edition, 'fighter', 5, { 4: 'wizard' }), edition);
    const { battle, me } = at;
    me.hp = me.maxHp - 20;
    const picked: string[] = [];
    battle.asking = askingWith(({ id }) => id !== 'me', []);
    try {
      restShort(
        me,
        rolls(),
        askedAtRest(battle, rolls(), () => undefined)
      );
    } catch (error) {
      if (!(error instanceof AskedNow)) throw error;
      picked.push(...error.asked.options.map(({ id, dice, left }) => `${id} ${dice} ${left}`));
    }
    expect(picked).toEqual([`${HIT_DIE}:d10 d10 3`, `${HIT_DIE}:d6 d6 2`]);
  });

  it('are counted by their kinds, and come back the larger first by the older rules', () => {
    const me = fighter();
    me.hp = 1;
    const thrown = restShort(me, () => 0);
    expect(thrown.map(({ sides, faces }) => [sides, faces.length])).toEqual([
      [10, 3],
      [6, 2],
    ]);
    expect([hitDiceLeft(me), hitDiceLeftOf(me.creature, me.used)]).toEqual([
      0,
      [
        { sides: 10, count: 0 },
        { sides: 6, count: 0 },
      ],
    ]);
    restLong(me, edition);
    const back = edition === '5.1' ? [2, 0] : [3, 2];
    expect(hitDiceLeftOf(me.creature, me.used).map(({ count }) => count)).toEqual(back);
  });

  it('are slots by the level it has as a wizard alone', () => {
    const me = facing(followerOf(edition, 'cleric', 7, { 6: 'wizard' }), edition).me;
    me.used = { 'slot:1': 4, 'slot:2': 3 };
    restShort(me, rolls());
    expect(me.used).toMatchObject({ 'slot:1': 3, 'slot:2': 3 });
  });
});

describe('the spells somebody has ready by several callings', () => {
  it('are changed for others by each of them for itself', () => {
    const { battle, me } = facing(followerOf('5.2.1', 'cleric', 4, { 3: 'druid' }));
    restLong(me, '5.2.1');
    const open = spellsAfresh(battle, me).filter(({ by }) => by === 'prepares');
    expect(open.map(({ calling }) => calling)).toEqual(['cleric', 'druid']);
    const [, { gone, comeFor, calling }] = open;
    const come = comeFor(gone[0])[0];
    expect(changeSpell(battle, me, { by: 'prepares', calling }, gone[0], come)).toBe(0);
    const idsOf = (of: string): string[] =>
      castings(me).flatMap((one) => (one.calling === of ? one.spells.map(({ spell }) => spell) : []));
    expect(idsOf('druid')).toContain(come);
    expect(me.readied).toEqual([expect.objectContaining({ calling: 'druid', stays: true })]);
    const anew = asChosen(facing(followerOf('5.2.1', 'cleric', 4, { 3: 'druid' })).me.creature, me, battle.spellOf);
    expect(anew.actions?.some((one) => one.kind === 'spells' && one.spells.some(({ spell }) => spell === come))).toBe(
      true
    );
  });
});

describe('what is made for some callings', () => {
  it('is of use to one who took up one of them beside another', () => {
    const suits = (level: number): boolean =>
      suitsWearer(followerOf('5.2.1', 'fighter', level, { 3: 'wizard' }), 'staff-of-fire', '5.2.1');
    expect([suits(2), suits(3)]).toEqual([false, true]);
  });
});
