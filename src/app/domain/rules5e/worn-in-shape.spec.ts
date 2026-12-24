import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import { type Answer, type Asked, AskedNow, askingWith, PASS } from '@axe/domain/rules5e/asking';
import { type Battle, type Beat, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { asideUsesOf, doAside, hasAsides, secondsAside } from '@axe/domain/rules5e/casting-aside';
import { armourOf, dropEffects } from '@axe/domain/rules5e/conditions';
import { gripOf, heldThingsOf } from '@axe/domain/rules5e/grips';
import { doByHand, DRESSES, HAND_PICK, handUsesOf } from '@axe/domain/rules5e/hand';
import { curseOf, withGear } from '@axe/domain/rules5e/magic-items';
import { restLong, restShort } from '@axe/domain/rules5e/resting';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { shapeInto } from '@axe/domain/rules5e/shapes';
import { tendingOf } from '@axe/domain/rules5e/tending-aside';
import { usesOf } from '@axe/domain/rules5e/uses';
import { asTheyGo, hasGearAtHand, secondsToDon, shed } from '@axe/domain/rules5e/worn-in-shape';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS = ['5.1', '5.2.1'] as const;
const RING = ['ring-of-protection'];
/** What a druid casts: one spell that takes what it carries, and one that takes none of that. */
const SPELLS = ['shapechange', 'cure-wounds', 'barkskin'];

/** Turns somebody into something by a spell, with the turn before it again. */
function turnInto(battle: Battle, spell: string, form: string): Beat[] {
  const a = fighterIn(battle, 'a');
  const use = handUsesOf(battle, a).find((one) => one.name === spell && one.form === form && one.isReady)!;
  const beats = doByHand(battle, a, { key: use.key, targets: ['a'] }, rolls())!;
  a.spent = freshTurn();
  return beats;
}

/** A caster with a ring on that turns itself into something by a spell, and what it is then. */
function turned(edition: RulesEdition, spell: string, form: string, over: Partial<Creature> = {}) {
  const own = casterOf({ [spell]: 9 }, { cr: 17, hp: 60, size: 'medium', ...over });
  const battle = battleOf([['a', withGear(own, RING, edition), 5, 5]], {
    edition,
    pouch: { 'potion-of-healing': 1 },
  });
  turnInto(battle, spell, form);
  return { battle, a: fighterIn(battle, 'a') };
}

/** A druid with a ring on that a hand sees to, turning itself into something with what is answered to each ask. */
function changing(edition: RulesEdition, forms: readonly string[], picks: readonly string[]) {
  const answers: Answer[] = [];
  const asks: Asked[] = [];
  for (;;) {
    const spells = rulesShelf(edition).spells.filter(({ id }) => SPELLS.includes(id));
    const druid: Creature = { ...adventurerOf('druid', 17, edition, { spells }), size: 'medium' };
    const battle = battleOf(
      [
        ['a', withGear(druid, RING, edition), 5, 5],
        ['foe', dummy(), 15, 15],
      ],
      { edition, pouch: { 'potion-of-healing': 1 } }
    );
    battle.asking = askingWith(({ side }) => side === 'foes', answers);
    try {
      const beats = forms.flatMap((form) => turnInto(battle, 'shapechange', form));
      return { battle, a: fighterIn(battle, 'a'), own: withGear(druid, RING, edition), beats, asks };
    } catch (error) {
      if (!(error instanceof AskedNow) || asks.length >= picks.length) throw error;
      asks.push(error.asked);
      answers.push({ key: error.asked.key, pick: picks[asks.length - 1] });
    }
  }
}

/** Has somebody be itself again, as the spell that has it in a shape ends. */
function beItself(a: Fighter): void {
  expect(a.form).toBeDefined();
  dropEffects(a, ({ shapes }) => shapes === true);
  a.holding = undefined;
}

function drinks({ battle, a }: { battle: Battle; a: Fighter }): boolean {
  return (['action', 'bonus'] as const).some((as) => usesOf(battle, a, as).some(({ action }) => action.pouch));
}

function casts({ battle, a }: { battle: Battle; a: Fighter }, spell: string): boolean {
  return (['action', 'bonus'] as const).some((as) =>
    usesOf(battle, a, as).some(({ cast }) => cast?.spell.id === spell)
  );
}

const strikes = (battle: Battle, a: Fighter): string[] =>
  handUsesOf(battle, a)
    .filter(({ sort, isReady }) => sort === 'blow' && isReady)
    .map(({ name }) => name);

/** What becomes of what one goes about with, as it is asked: the ways there are. */
const waysAsked = ({ asks }: { asks: readonly Asked[] }): (string | undefined)[][] =>
  asks.filter(({ about }) => about.is === 'wears').map(({ options }) => options.map(({ gear }) => gear));

describe('what somebody wears as it changes shape', () => {
  it.each(EDITIONS)('has a ring work on in a shape of the same size with hands, by %s', (edition) => {
    const { battle, a } = turned(edition, 'shapechange', 'mage');
    expect(armourOf(a)).toBe(rulesShelf(edition).monster('mage').ac + 1);
    expect(hasGearAtHand(a)).toBe(true);
    expect(drinks({ battle, a })).toBe(true);
  });

  it('has what does not fit go into the shape by the older rules, and fit it by the newer', () => {
    for (const edition of EDITIONS) {
      const isNewer = edition === '5.2.1';
      for (const form of ['brown-bear', 'wolf', 'cloud-giant']) {
        const one = turned(edition, 'shapechange', form);
        expect(armourOf(one.a), `${edition} ${form}`).toBe(rulesShelf(edition).monster(form).ac + (isNewer ? 1 : 0));
        expect(hasGearAtHand(one.a), `${edition} ${form}`).toBe(isNewer);
        expect(drinks(one), `${edition} ${form}`).toBe(isNewer);
      }
    }
  });

  it.each(EDITIONS)('has everything go into a shape somebody is turned into, by %s', (edition) => {
    const one = turned(edition, 'polymorph', 'brown-bear');
    expect(armourOf(one.a)).toBe(rulesShelf(edition).monster('brown-bear').ac);
    expect(hasGearAtHand(one.a)).toBe(false);
    expect(drinks(one)).toBe(false);
  });

  it.each(EDITIONS)('goes by its armour where that is better than the hide of the shape, by %s', (edition) => {
    const clad = { ac: 16, wears: 'chain-shirt', tags: ['shield'] } as const;
    const worn = (form: string) => {
      const { a } = turned(edition, 'shapechange', form, { ...clad, tags: [...clad.tags] });
      return [armourOf(a), a.creature.wears, a.creature.tags?.includes('shield') ?? false];
    };
    const dex = Math.min(2, Math.floor((rulesShelf(edition).monster('mage').scores[1] - 10) / 2));
    expect(worn('mage')).toEqual([13 + dex + 2 + 1, 'chain-shirt', true]);
    const { ac } = rulesShelf(edition).monster('young-red-dragon');
    expect(worn('young-red-dragon')).toEqual(
      edition === '5.2.1' ? [ac + 1, 'chain-shirt', false] : [ac, undefined, false]
    );
    const bear = rulesShelf(edition).monster('brown-bear');
    const bearing = Math.floor((bear.scores[1] - 10) / 2);
    expect(worn('brown-bear')).toEqual(
      edition === '5.2.1' ? [13 + bearing + 1, 'chain-shirt', false] : [bear.ac, undefined, false]
    );
  });

  it('is asked of a hand as the books have it: worn where it fits, part of the shape by the older, or let fall', () => {
    expect(waysAsked(changing('5.1', ['mage'], ['worn']))).toEqual([['worn', 'merged', 'fallen']]);
    expect(waysAsked(changing('5.1', ['wolf'], ['merged']))).toEqual([['merged', 'fallen']]);
    for (const form of ['mage', 'wolf']) {
      expect(waysAsked(changing('5.2.1', [form], ['worn']))).toEqual([['worn', 'fallen']]);
    }
  });

  it('stays as it is where a druid takes the shape of a beast, by either edition', () => {
    for (const edition of EDITIONS) {
      const own = adventurerOf('druid', 8, edition, { picks: { people: 'human', 'known-form-1': 'ape' } });
      const ways = (form: string) => {
        const battle = battleOf([['a', withGear(own, RING, edition), 5, 5]], { edition });
        const a = fighterIn(battle, 'a');
        battle.asking = askingWith(() => false, []);
        const use = handUsesOf(battle, a).find((one) => one.way === form && one.isReady)!;
        try {
          doByHand(battle, a, { key: use.key }, rolls());
        } catch (error) {
          if (error instanceof AskedNow) return error.asked.options.map(({ gear }) => gear);
          throw error;
        }
        return [];
      };
      expect([ways('ape'), ways('wolf')], edition).toEqual([
        ['worn', 'merged', 'fallen'],
        ['merged', 'fallen'],
      ]);
    }
  });

  it('is worn where it can be, and part of the shape elsewhere, where a hand says nothing of it', () => {
    const gear = (edition: RulesEdition, form: string) => changing(edition, [form], [PASS]).a.form?.gear;
    expect([gear('5.1', 'mage'), gear('5.1', 'wolf'), gear('5.2.1', 'wolf')]).toEqual(['worn', 'merged', 'worn']);
  });

  it('is of no use as part of the shape, nor for any spell that takes some of it, and there again after', () => {
    const [worn, merged] = ['worn', 'merged'].map((pick) => changing('5.1', ['mage'], [pick]));
    const does = (one: typeof worn) => [drinks(one), casts(one, 'barkskin'), casts(one, 'cure-wounds')];
    expect(does(worn)).toEqual([true, true, true]);
    expect(does(merged)).toEqual([false, false, true]);
    expect(armourOf(merged.a)).toBe(rulesShelf('5.1').monster('mage').ac);
    beItself(merged.a);
    expect([armourOf(merged.a), merged.a.unclad, merged.battle.dropped]).toEqual([merged.own.ac, undefined, undefined]);
    expect(does(merged)).toEqual([true, true, true]);
  });
});

describe.each(EDITIONS)('what somebody lets fall as it changes shape by the %s rules', (edition: RulesEdition) => {
  /** What a druid holds, and what the past of the newer book gave it beside that. */
  const held = ['Scimitar', 'Sling', ...(edition === '5.1' ? [] : ['Quarterstaff'])];
  const fallen = (form = 'mage') => changing(edition, [form], ['fallen']);

  it('lies where it stands, and is of no use in the shape', () => {
    const one = fallen();
    expect(one.beats).toContainEqual({ is: 'sheds', who: 'a' });
    expect(one.battle.dropped?.map(({ name, at }) => [name, at])).toEqual(held.map((name) => [name, one.a.at]));
    expect([armourOf(one.a), drinks(one), casts(one, 'barkskin'), casts(one, 'cure-wounds')]).toEqual([
      rulesShelf(edition).monster('mage').ac,
      false,
      false,
      true,
    ]);
  });

  it('is missing from it once it is itself again, till it picks up its weapons where they lie', () => {
    const one = fallen();
    const dex = Math.floor((one.own.scores[1] - 10) / 2);
    beItself(one.a);
    expect([armourOf(one.a), one.a.creature.gear, one.a.creature.tags]).not.toEqual([one.own.ac, RING, one.own.tags]);
    expect(armourOf(one.a)).toBe(10 + dex);
    expect(one.a.creature.tags ?? []).not.toContain('shield');
    expect(strikes(one.battle, one.a)).not.toContain('Scimitar');
    const at = one.a.at;
    one.a.at += 3;
    expect(doByHand(one.battle, one.a, { key: `${HAND_PICK}/Scimitar` }, rolls())).toBeNull();
    one.a.at = at;
    expect(doByHand(one.battle, one.a, { key: `${HAND_PICK}/Scimitar` }, rolls())).toEqual([
      { is: 'pickUp', who: 'a', name: 'Scimitar' },
    ]);
    expect(strikes(one.battle, one.a)).toContain('Scimitar');
    expect(one.battle.dropped?.map(({ name }) => name)).toEqual(held.slice(1));
  });

  it('is what it holds to be used as well, which is as good as it was once picked up', () => {
    const wand = 'wand-of-magic-missiles';
    const own = withGear(adventurerOf('druid', 17, edition), [...RING, wand], edition);
    const battle = battleOf([['a', own, 5, 5]], { edition });
    const a = fighterIn(battle, 'a');
    shapeInto(a, rulesShelf(edition).monster('mage'), { name: 'shapechange', by: 'a', gear: 'worn' }, edition);
    a.grip = [wand];
    shed(battle, a);
    expect([a.grip, battle.dropped?.map(({ name }) => name)]).toEqual([[], [...held, wand]]);
    beItself(a);
    expect([a.creature.gear, heldThingsOf(a), gripOf(battle, a)]).toEqual([[wand], [wand], []]);
    doByHand(battle, a, { key: `${HAND_PICK}/${wand}` }, rolls());
    expect(gripOf(battle, a)).toEqual([wand]);
  });

  it('is none of what the shape strikes with, though it be of the same name', () => {
    const one = fallen('bandit-captain');
    expect(one.battle.dropped?.some(({ name }) => name === 'Scimitar')).toBe(true);
    expect(strikes(one.battle, one.a)).toContain('Scimitar');
  });

  it('lies there still as it changes into something else, and nothing is asked of it again', () => {
    const one = changing(edition, ['mage', 'bandit-captain'], ['fallen']);
    expect([one.asks.length, one.a.form?.id, one.a.form?.gear]).toEqual([1, 'bandit-captain', 'fallen']);
    expect(one.battle.dropped).toHaveLength(held.length);
  });

  it('is asked of anew for each shape, as long as it has not fallen', () => {
    const one = changing(edition, ['mage', 'bandit-captain'], ['worn', 'fallen']);
    expect([one.asks.length, one.a.form?.gear, one.battle.dropped?.length]).toEqual([2, 'fallen', held.length]);
    expect(one.beats.filter(({ is }) => is === 'sheds')).toHaveLength(1);
  });

  it('is put on again in the time its armour takes, with no fight on and in no shape', () => {
    const { battle, a } = fallen();
    const key = () => asideUsesOf(battle, a).find(({ name }) => name === DRESSES)?.key;
    battle.leisure = true;
    expect([key(), tendingOf(battle, a)?.key === 'dress']).toEqual([undefined, false]);
    beItself(a);
    a.creature = { ...a.creature, actions: [], bonus: [], traits: [] };
    expect([hasAsides(a), key()]).toEqual([true, 'dress']);
    expect(secondsAside(battle, a, 'dress')).toBe(edition === '5.1' ? 60 : 300);
    expect(tendingOf(battle, a)).toEqual({ key: 'dress' });
    expect(doAside(battle, a, { key: 'dress' }, rolls())).toEqual([{ is: 'dresses', who: 'a' }]);
    expect([a.unclad, key(), hasAsides(a)]).toEqual([undefined, undefined, false]);
  });

  it('is not put on in a fight, and is on again after any rest but one in the shape', () => {
    const { battle, a } = fallen();
    beItself(a);
    expect(handUsesOf(battle, a).some(({ name }) => name === DRESSES)).toBe(false);
    expect(doByHand(battle, a, { key: 'dress' }, rolls())).toBeNull();
    for (const rests of [() => restShort(a, rolls()), () => restLong(a, edition)]) {
      a.unclad = 60;
      rests();
      expect(a.unclad).toBeUndefined();
    }
    const shaped = fallen().a;
    restShort(shaped, rolls());
    expect(shaped.unclad).toBe(edition === '5.1' ? 60 : 300);
  });
});

it('takes somebody in no armour a moment to put on what it wears, and lets go of what a curse has not', () => {
  const own = casterOf({ shapechange: 9 }, { cr: 17, hp: 60, ac: 11 });
  const battle = battleOf([['a', withGear(own, RING, '5.1'), 5, 5]], { edition: '5.1' });
  const a = fighterIn(battle, 'a');
  const answers: Answer[] = [{ key: '0/wears/a/a//shapechange', pick: 'fallen' }];
  battle.asking = askingWith(() => false, answers);
  turnInto(battle, 'shapechange', 'mage');
  expect([a.unclad, a.unshaped?.ac, a.unshaped?.gear]).toEqual([6, 11, undefined]);
});

describe.each(EDITIONS)('somebody without so much of what they wear, by the %s rules', (edition) => {
  const own = casterOf({}, { ac: 20, wears: 'plate', tags: ['shield'] });
  const worn = ['armour-1', curseOf('armour-1'), 'shield-1', 'ring-of-protection'];
  const without = (...unworn: ('armour' | 'shield')[]): Creature =>
    asTheyGo(withGear(own, worn, edition), { unclad: 1, unworn }, edition);

  it('has the magic of what is off do nothing, and all the rest of it on', () => {
    const [armour, shield] = [without('armour'), without('shield')];
    const dex = Math.floor((own.scores[1] - 10) / 2);
    expect([armour.gear, armour.wears, armour.ac]).toEqual([worn.slice(1), undefined, 10 + dex + 2 + 1 + 1]);
    expect([shield.gear, shield.wears, shield.ac]).toEqual([
      worn.filter((id) => id !== 'shield-1'),
      'plate',
      18 + 1 + 1,
    ]);
    expect(asTheyGo(own, { unclad: undefined }, edition)).toBe(own);
  });

  it('takes as long to put that on as it all takes one after the other', () => {
    const seconds = (wears: Creature['wears'], ...off: ('armour' | 'shield')[]): number =>
      secondsToDon({ ...own, wears, tags: [] }, off);
    expect([
      seconds('leather', 'armour'),
      seconds('hide', 'armour'),
      seconds('plate', 'armour', 'shield'),
      seconds('plate', 'shield'),
      seconds(undefined, 'armour'),
    ]).toEqual([60, 300, 606, 6, 0]);
  });
});

describe('casting in a shape that keeps every feature', () => {
  /** What takes words and gestures, words alone, and gestures alone. */
  const CAST = ['fire-bolt', 'misty-step', 'hypnotic-pattern'];

  const castIn = (edition: RulesEdition, form: string): boolean[] => {
    const own = casterOf(Object.fromEntries(CAST.map((spell) => [spell, 9])), { cr: 17, hp: 60, size: 'medium' });
    const battle = battleOf(
      [
        ['a', own, 5, 5],
        ['foe', dummy(), 6, 5],
      ],
      { edition }
    );
    const a = fighterIn(battle, 'a');
    shapeInto(
      a,
      rulesShelf(edition).monster(form),
      { name: 'shapechange', by: 'a', mind: true, keeps: 'features' },
      edition
    );
    return CAST.map((spell) => casts({ battle, a }, spell));
  };

  it.each(EDITIONS)('takes a voice for the words and hands for the gestures, by the rules of %s', (edition) => {
    expect(castIn(edition, 'mage')).toEqual([true, true, true]);
    expect(castIn(edition, 'couatl')).toEqual([false, true, false]);
    expect(castIn(edition, 'ape')).toEqual([false, false, true]);
    expect(castIn(edition, 'wolf')).toEqual([false, false, false]);
  });
});
