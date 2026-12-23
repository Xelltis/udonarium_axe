import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import { type Answer, type Asked, AskedNow, askingWith, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn, winnerOf } from '@axe/domain/rules5e/battle';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { asideUsesOf, doAside, hasAsides } from '@axe/domain/rules5e/casting-aside';
import { stopHolding } from '@axe/domain/rules5e/conditions';
import {
  doByHand,
  HAND_UNHOLD,
  handReach,
  type HandUse,
  handUsesOf,
  likeliestCell,
  outlook,
  prospectsOf,
  useBehind,
} from '@axe/domain/rules5e/hand';
import { hurt } from '@axe/domain/rules5e/harm';
import { withGear } from '@axe/domain/rules5e/magic-items';
import { clearAfterFight } from '@axe/domain/rules5e/resting';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { CELLS_OF_SIZE } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { formsFor } from '@axe/domain/rules5e/shapes';
import { mightOf } from '@axe/domain/rules5e/summons';
import { usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS = ['5.1', '5.2.1'] as const;

function told<K extends Beat['is']>(beats: readonly Beat[] | null, is: K): Extract<Beat, { is: K }>[] {
  return (beats ?? []).filter((beat): beat is Extract<Beat, { is: K }> => beat.is === is);
}

/** What a hand may do with a spell now, once for each way and each shape there is. */
function offered(battle: Battle, spell: string, who = 'a'): HandUse[] {
  return handUsesOf(battle, fighterIn(battle, who)).filter(({ name, isReady }) => name === spell && isReady);
}

/** Casts a spell by hand with a shape chosen for it, at the nearest cell there is where it is cast at one. */
function shapes(
  battle: Battle,
  spell: string,
  form: string,
  targets: readonly string[] = [],
  draw: Draw = rolls(),
  how?: string
): Beat[] {
  const use = offered(battle, spell).find((one) => one.form === form && one.how === how);
  if (!use) throw new Error(`${spell} turns nobody into ${form}`);
  const a = fighterIn(battle, 'a');
  const put = use.asks === 'place' ? { at: likeliestCell(battle, a, use.key)! } : {};
  const beats = doByHand(battle, a, { key: use.key, targets, ...put }, draw);
  if (!beats) throw new Error(`${spell} cannot be cast at ${targets.join()}`);
  return beats;
}

/** The most a hand is asked on the way: whatever asks for more goes on asking without end. */
const MOST_ASKS = 40;

/** Does something with a hand answering whatever it asks on the way. */
function answered(make: () => Battle, does: (battle: Battle) => Beat[], picks: readonly string[]) {
  const answers: Answer[] = [];
  const asks: Asked[] = [];
  for (;;) {
    const battle = make();
    battle.asking = askingWith(({ side }) => side === 'foes', answers);
    try {
      return { battle, beats: does(battle), asks };
    } catch (error) {
      if (!(error instanceof AskedNow) || asks.length >= MOST_ASKS) throw error;
      asks.push(error.asked);
      answers.push({ key: error.asked.key, pick: picks[(asks.length - 1) % picks.length] });
    }
  }
}

/** Those a use of a hand's may be turned on, by their ids. */
function meantBy(battle: Battle, key: string, who = 'a'): string[] {
  const one = fighterIn(battle, who);
  return prospectsOf(battle, one, key, handReach(battle, one)).map((prospect) => prospect.who);
}

/** Harms somebody a little at a time, so that it goes on concentrating on what it does. */
function wear(battle: Battle, who: Fighter, amount: number): Beat[] {
  const beats: Beat[] = [];
  for (let left = amount; left > 0; left -= 20) {
    beats.push(
      ...hurt(battle, who, [{ amount: Math.min(left, 20), type: 'force' }], { name: 'Force' }, rolls([20, 20]))
    );
  }
  return beats;
}

/** Has the next turn of whoever is up come, with everything to spend again. */
function nextTurn(battle: Battle, who = 'a'): Fighter {
  const one = fighterIn(battle, who);
  battle.turn = who;
  one.spent = freshTurn();
  return one;
}

const druid = (spell: string, level = 17, over: Partial<Creature> = {}): Creature =>
  casterOf({ [spell]: 9 }, { cr: level, hp: 60, ...over });

const tensed = (over: Partial<Creature> = {}): Creature => dummy({ hp: 40, cr: 3, hitDice: '6d8', ...over });

describe.each(EDITIONS)('the shape a hand chooses for polymorph by the %s rules', (edition: RulesEdition) => {
  const fight = (foe = tensed(), over: Partial<Creature> = {}): Battle =>
    battleOf(
      [
        ['a', druid('polymorph', 9, over), 5, 5],
        ['b', dummy({ cr: 1 }), 5, 10],
        ['foe', foe, 10, 5],
      ],
      { edition }
    );

  it('is any beast somebody there may be turned into, the strongest first', () => {
    const uses = offered(fight(), 'polymorph');
    const { monster, monsters } = rulesShelf(edition);
    const beasts = monsters.filter(({ type, swarm, cr }) => type === 'beast' && !swarm && cr <= 9);
    expect(new Set(uses.map(({ form }) => form))).toEqual(new Set(beasts.map(({ id }) => id)));
    const crs = uses.map(({ form }) => monster(form!).cr);
    expect(crs).toEqual([...crs].sort((one, other) => other - one));
    expect(uses[0]).toMatchObject({ asks: 'anyone', most: 1, isForm: true, way: uses[0].form });
    expect(uses[0].how).toBeUndefined();
  });

  it('is what one who fails the save turns into, and not the weakest there is', () => {
    const battle = fight();
    const beats = shapes(battle, 'polymorph', 'brown-bear', ['foe'], rolls([2, 20]));
    expect(told(beats, 'shape')).toMatchObject([{ who: 'foe', into: 'brown-bear', by: 'a' }]);
    expect(fighterIn(battle, 'foe').creature.id).toBe('brown-bear');
  });

  it('is one of no more challenge than that of whom it is for', () => {
    const battle = fight();
    const meant = (form: string): string[] => {
      const { key } = offered(battle, 'polymorph').find((one) => one.form === form)!;
      return meantBy(battle, key);
    };
    expect(meant('giant-scorpion').sort()).toEqual(['a', 'foe']);
    expect(meant('giant-ape').sort()).toEqual(['a']);
    expect(meant('brown-bear').sort()).toEqual(['a', 'b', 'foe']);
  });

  it('is saved against with what makes a grave save, which the chance told of counts', () => {
    const proud = tensed({
      traits: [{ name: 'Legendary Resistance', text: '', does: 'legendaryResistance', perDay: 1 }],
    });
    const battle = fight(proud);
    const beats = shapes(battle, 'polymorph', 'rat', ['foe'], rolls([2, 20]));
    expect(told(beats, 'save')).toMatchObject([{ who: 'foe', ability: 'wis', made: true }]);
    expect(told(beats, 'shape')).toEqual([]);
    expect(fighterIn(battle, 'foe').used['Legendary Resistance']).toBe(1);
    const bare = fight();
    const { key } = offered(bare, 'polymorph')[0];
    const use = useBehind(bare, fighterIn(bare, 'a'), key)!;
    const look = outlook(bare, fighterIn(bare, 'a'), { use }, fighterIn(bare, 'foe'));
    expect(look).toMatchObject({ is: 'fails' });
    expect(look.chance).toBeCloseTo(0.6);
  });

  it('leaves whoever has it with no spells and nothing out of the pouch', () => {
    const battle = fight();
    battle.pouch = { 'potion-of-healing': 1 };
    shapes(battle, 'polymorph', 'brown-bear', ['a']);
    const a = nextTurn(battle);
    const all = [...usesOf(battle, a, 'action'), ...usesOf(battle, a, 'bonus')];
    expect(all.filter(({ cast }) => cast)).toEqual([]);
    expect(all.filter(({ action }) => action.pouch)).toEqual([]);
    expect(all.length).toBeGreaterThan(0);
  });
});

describe.each(EDITIONS)('a wand and a scroll of polymorph by the %s rules', (edition: RulesEdition) => {
  it('have the shape chosen as the spell has', () => {
    const { spells } = rulesShelf(edition);
    const wizard = adventurerOf('wizard', 9, edition, { spells });
    const cleric = withGear(adventurerOf('cleric', 9, edition, { spells }), ['wand-of-polymorph'], edition);
    for (const [creature, pouch] of [
      [wizard, { 'spell-scroll/polymorph': 1 }],
      [cleric, {}],
    ] as [Creature, Record<string, number>][]) {
      const battle = battleOf([['a', creature, 5, 5]], { edition, pouch });
      const a = fighterIn(battle, 'a');
      const isOfThing = ({ key }: HandUse): boolean => !Object.keys(pouch).length || key.includes('/pouch/');
      const [use, ...more] = handUsesOf(battle, a).filter((one) => one.form === 'brown-bear' && isOfThing(one));
      expect([use?.isReady, more]).toEqual([true, []]);
      doByHand(battle, a, { key: use.key, targets: ['a'] }, rolls([20, 20]));
      expect(a.form?.id, use.key).toBe('brown-bear');
    }
  });

  it('are read one of the ways of a spell that has several, as that is cast', () => {
    const { spells } = rulesShelf(edition);
    const wizard = adventurerOf('wizard', 17, edition, { spells });
    const battle = battleOf([['a', wizard, 5, 5]], { edition, pouch: { 'spell-scroll/true-polymorph': 1 } });
    const uses = handUsesOf(battle, fighterIn(battle, 'a')).filter(({ key }) => key.includes('/pouch/'));
    expect(new Set(uses.map(({ how }) => how))).toEqual(new Set(['into-creature', 'into-thing', 'out-of-thing']));
  });
});

describe('polymorph', () => {
  const unturned = (edition: RulesEdition, over: Partial<Creature> = {}): Battle =>
    battleOf(
      [
        ['a', druid('polymorph', 9), 5, 5],
        ['b', tensed({ cr: 6, type: 'fey', ...over }), 7, 5],
      ],
      { edition }
    );
  const turned = (edition: RulesEdition, over: Partial<Creature> = {}) => {
    const battle = unturned(edition, over);
    const beats = shapes(battle, 'polymorph', 'brown-bear', ['b']);
    return { battle, beats, b: fighterIn(battle, 'b') };
  };

  it('has hit points of its own by the older rules, the harm left over going on to those of whom it is', () => {
    const { battle, b } = turned('5.1');
    const { hp } = rulesShelf('5.1').monster('brown-bear');
    expect(b).toMatchObject({ hp: 40, tempHp: 0, form: { id: 'brown-bear', hp, maxHp: hp } });
    expect(b.creature.type).toBe('beast');
    const beats = hurt(battle, b, [{ amount: hp + 7, type: 'fire' }], { name: 'Fire' }, rolls());
    expect(told(beats, 'shape')).toMatchObject([{ who: 'b', into: null }]);
    expect(b).toMatchObject({ hp: 33, form: undefined });
  });

  it('brings temporary hit points by the newer, the hit points, the hit dice and the kind of whom it is staying', () => {
    const { battle, b } = turned('5.2.1');
    const { hp } = rulesShelf('5.2.1').monster('brown-bear');
    expect(b).toMatchObject({ hp: 40, tempHp: hp, form: { id: 'brown-bear' } });
    expect(b.form?.hp).toBeUndefined();
    expect(b.creature).toMatchObject({ type: 'fey', hp: 40, hitDice: '6d8' });
    hurt(battle, b, [{ amount: hp - 1, type: 'fire' }], { name: 'Fire' }, rolls());
    expect(b).toMatchObject({ hp: 40, tempHp: 1, form: { id: 'brown-bear' } });
    const beats = hurt(battle, b, [{ amount: 4, type: 'fire' }], { name: 'Fire' }, rolls());
    expect(told(beats, 'shape')).toMatchObject([{ who: 'b', into: null }]);
    expect(b).toMatchObject({ hp: 37, tempHp: 0, form: undefined });
  });

  it('is told of beforehand by the hit points it lends whoever is turned, by the newer rules alone', () => {
    const lends = (edition: RulesEdition) => offered(unturned(edition), 'polymorph').map(({ lendsHp }) => lendsHp);
    expect(new Set(lends('5.1'))).toEqual(new Set([undefined]));
    expect(new Set(lends('5.2.1'))).toEqual(new Set([true]));
  });

  it('takes what is left of those along as it ends', () => {
    const { battle, b } = turned('5.2.1');
    hurt(battle, b, [{ amount: 5, type: 'fire' }], { name: 'Fire' }, rolls());
    stopHolding(battle, fighterIn(battle, 'a'));
    expect(b).toMatchObject({ hp: 40, tempHp: 0, form: undefined });
  });

  it('does nothing to a shapechanger or to one with no hit points by the older rules alone', () => {
    const changer = tensed({ cr: 6, tags: ['shapechanger'] });
    const forms = (edition: RulesEdition, creature: Creature, hp = 10): number => {
      const battle = battleOf(
        [
          ['a', druid('polymorph', 9), 5, 5],
          ['foe', creature, 7, 5],
        ],
        { edition }
      );
      const foe = fighterIn(battle, 'foe');
      foe.hp = hp;
      return formsFor(battle, fighterIn(battle, 'a'), battle.spellOf('polymorph')!.shape!, foe).length;
    };
    expect(forms('5.1', changer)).toBe(0);
    expect(forms('5.2.1', changer)).toBeGreaterThan(0);
    expect(forms('5.1', tensed(), 0)).toBe(0);
    expect(forms('5.2.1', tensed(), 0)).toBeGreaterThan(0);
  });
});

describe.each(EDITIONS)('animal shapes by the %s rules', (edition: RulesEdition) => {
  const FRIENDS = Array.from({ length: 14 }, (_, nth) => `b${nth}`);
  const party = (): Battle =>
    battleOf(
      [
        ['a', druid('animal-shapes'), 5, 5],
        ...FRIENDS.map((id, nth): [string, Creature, number, number] => [
          id,
          tensed({ hp: 50 }),
          1 + 2 * (nth % 5),
          [1, 3, 8][Math.floor(nth / 5)],
        ]),
      ],
      { edition }
    );
  const isOlder = edition === '5.1';

  it('turns any number of the willing, each into a beast chosen for it, none above Large or of a challenge above 4', () => {
    const [first] = offered(party(), 'animal-shapes');
    expect(first).toMatchObject({ asks: 'ally', most: Infinity });
    const { battle, asks } = answered(party, (one) => shapes(one, 'animal-shapes', 'elk', FRIENDS), [
      'brown-bear',
      PASS,
      'wolf',
    ]);
    expect(asks).toHaveLength(13);
    expect(asks[0].about).toEqual({ is: 'shapes', who: 'a', at: 'b1', name: 'animal-shapes' });
    const { monster } = rulesShelf(edition);
    for (const { form } of asks[0].options) {
      const { cr, size, type } = monster(form!);
      expect(cr).toBeLessThanOrEqual(4);
      expect(['tiny', 'small', 'medium', 'large']).toContain(size);
      expect(type).toBe('beast');
    }
    const into = FRIENDS.map((id) => fighterIn(battle, id).form?.id);
    expect(into.slice(0, 4)).toEqual(['elk', 'brown-bear', 'elk', 'wolf']);
    expect(into.every((one) => one !== undefined)).toBe(true);
  });

  it('takes each somebody has room for where it stands, and none above Large where there is room for more', () => {
    const { monster } = rulesShelf(edition);
    const formsOf = (...where: [string, number, number][]) => {
      const met = where.map(([id, col, row]): [string, Creature, number, number] => [
        id,
        id === 'a' ? druid('animal-shapes') : tensed(),
        col,
        row,
      ]);
      const battle = battleOf(met, { edition });
      const uses = offered(battle, 'animal-shapes');
      return { battle, uses, sizes: new Set(uses.map(({ form }) => monster(form!).size)) };
    };
    expect(formsOf(['a', 5, 5], ['b', 5, 12]).sizes).toEqual(new Set(['tiny', 'small', 'medium', 'large']));
    expect(formsOf(['a', 5, 5], ['b', 6, 5], ['foe', 7, 5]).sizes).toEqual(new Set(['tiny', 'small', 'medium']));
    const { battle, uses } = formsOf(['a', 5, 5], ['b', 6, 5], ['foe', 7, 5], ['c', 5, 12]);
    expect(meantBy(battle, uses.find(({ form }) => form === 'elk')!.key)).toEqual(['a', 'b', 'c']);
  });

  it('turns none into others that another caster has turned or that are out of the fight', () => {
    const battle = battleOf(
      [
        ['a', druid('animal-shapes'), 5, 5],
        ['b', tensed(), 5, 10],
        ['d', druid('animal-shapes'), 10, 5],
      ],
      { edition }
    );
    shapes(battle, 'animal-shapes', 'wolf', ['b']);
    const again = (who: string) => {
      nextTurn(battle, who);
      return offered(battle, 'animal-shapes', who).filter((use) => use.again === 'changes').length;
    };
    expect(again('d')).toBe(0);
    expect(again('a')).toBeGreaterThan(0);
    fighterIn(battle, 'b').gone = true;
    expect(again('a')).toBe(0);
  });

  it('turns them into others however far off they have gone by then', () => {
    const battle = battleOf(
      [
        ['a', druid('animal-shapes'), 1, 1],
        ['b', tensed(), 1, 5],
      ],
      { edition }
    );
    shapes(battle, 'animal-shapes', 'wolf', ['b']);
    const b = fighterIn(battle, 'b');
    b.at = 18 * 20 + 18;
    nextTurn(battle);
    const use = offered(battle, 'animal-shapes').find(({ again, form }) => again === 'changes' && form === 'elk')!;
    expect(meantBy(battle, use.key)).toEqual(['b']);
    expect(doByHand(battle, fighterIn(battle, 'a'), { key: use.key, targets: ['b'] }, rolls())).not.toBeNull();
    expect(b.form?.id).toBe('elk');
  });

  it('has the rest be what gets about where they are, where none is chosen for them that cannot be the first one’s', () => {
    const packed = (): Battle =>
      battleOf(
        [
          ['a', druid('animal-shapes'), 12, 12],
          ['b', tensed(), 9, 12],
          ['c', tensed(), 11, 11],
          ['d', dummy(), 12, 11],
          ['foe', dummy(), 12, 10],
        ],
        { edition }
      );
    const { battle } = answered(packed, (one) => shapes(one, 'animal-shapes', 'elk', ['b', 'c']), [PASS]);
    expect(fighterIn(battle, 'b').form?.id).toBe('elk');
    const { monster, monsters } = rulesShelf(edition);
    const fit = monsters.filter(
      ({ type, swarm, cr, size, speed }) =>
        type === 'beast' && !swarm && cr <= 4 && CELLS_OF_SIZE[size] === 1 && (!speed.swim || (speed.walk ?? 0) > 5)
    );
    expect(mightOf(monster(fighterIn(battle, 'c').form!.id))).toBe(Math.max(...fit.map(mightOf)));
  });

  it('asks anew for one that is in the very shape chosen for the rest already', () => {
    const { battle, asks } = answered(
      party,
      (one) => {
        shapes(one, 'animal-shapes', 'wolf', ['b0']);
        const a = nextTurn(one);
        const use = offered(one, 'animal-shapes').find(({ again, form }) => again === 'changes' && form === 'wolf')!;
        return doByHand(one, a, { key: use.key, targets: ['b0'] }, rolls())!;
      },
      ['brown-bear']
    );
    expect(asks).toHaveLength(1);
    expect(asks[0].options.map(({ id }) => id)).not.toContain('wolf');
    expect(fighterIn(battle, 'b0').form?.id).toBe('brown-bear');
  });

  it(`leaves them their minds, and ${isOlder ? 'has them concentrated on' : 'asks no concentration'}`, () => {
    const battle = party();
    const own = fighterIn(battle, 'b0').creature;
    shapes(battle, 'animal-shapes', 'wolf', ['b0']);
    const b = fighterIn(battle, 'b0');
    expect(b.creature.scores.slice(3)).toEqual(own.scores.slice(3));
    expect(b.creature.type).toBe(isOlder ? 'beast' : own.type);
    expect(fighterIn(battle, 'a').holding).toBe(isOlder ? 'animal-shapes' : undefined);
    const { hp } = rulesShelf(edition).monster('wolf');
    expect(isOlder ? b.form?.hp : b.tempHp).toBe(hp);
  });

  it('turns them into others on a later turn with an action, casting nothing', () => {
    const battle = party();
    shapes(battle, 'animal-shapes', 'wolf', ['b0', 'b1']);
    const b = fighterIn(battle, 'b0');
    hurt(battle, b, [{ amount: 6, type: 'fire' }], { name: 'Fire' }, rolls());
    const temp = b.tempHp;
    const a = nextTurn(battle);
    const slots = structuredClone(a.used);
    const again = handUsesOf(battle, a).filter(({ name, again: how }) => name === 'animal-shapes' && how === 'changes');
    const use = again.find(({ form }) => form === 'brown-bear')!;
    expect(use).toMatchObject({ asks: 'ally', most: Infinity, as: 'action' });
    expect(meantBy(battle, use.key)).toEqual(['b0', 'b1']);
    const beats = doByHand(battle, a, { key: use.key, targets: ['b0'] }, rolls());
    expect(told(beats, 'shape')).toEqual([
      { is: 'shape', who: 'b0', name: 'animal-shapes', into: 'brown-bear', by: 'a', called: 'Brown Bear' },
    ]);
    expect(told(beats, 'use')).toMatchObject([{ uncast: true }]);
    expect(a.used).toEqual(slots);
    expect(a.spent.action).toBe(true);
    const { hp } = rulesShelf(edition).monster('brown-bear');
    if (isOlder) expect(b.form).toMatchObject({ id: 'brown-bear', hp, maxHp: hp });
    else expect(b).toMatchObject({ tempHp: temp, form: { id: 'brown-bear' } });
    expect(b.creature.id).toBe('brown-bear');
    expect(b.effects.filter((one) => one.shapes)).toHaveLength(1);
  });

  it(`${isOlder ? 'is ended by none of them' : 'may be ended by each of them with a bonus action'}`, () => {
    const battle = party();
    shapes(battle, 'animal-shapes', 'wolf', ['b0']);
    const b = nextTurn(battle, 'b0');
    const back = handUsesOf(battle, b).find(({ name }) => name === 'regain-form');
    if (isOlder) return expect(back).toBeUndefined();
    expect(back).toMatchObject({ as: 'bonus', isReady: true });
    const beats = doByHand(battle, b, { key: back!.key }, rolls());
    expect(told(beats, 'shape')).toMatchObject([{ who: 'b0', into: null }]);
    expect(b).toMatchObject({ form: undefined, tempHp: 0, spent: { bonus: true } });
  });

  it('goes on once the hit points it brought are gone by the newer rules, and not by the older', () => {
    const battle = party();
    shapes(battle, 'animal-shapes', 'wolf', ['b0']);
    const b = fighterIn(battle, 'b0');
    const { hp } = rulesShelf(edition).monster('wolf');
    hurt(battle, b, [{ amount: hp + 3, type: 'fire' }], { name: 'Fire' }, rolls());
    expect(b.hp).toBe(47);
    expect(b.form?.id).toBe(isOlder ? undefined : 'wolf');
  });
});

describe('shapechange', () => {
  const magi = (edition: RulesEdition, over: Partial<Creature> = {}, level = 17): Battle =>
    battleOf(
      [
        ['a', druid('shapechange', level, { skills: { arcana: 9 }, ...over }), 5, 5],
        ['foe', dummy({ hp: 200 }), 12, 5],
      ],
      { edition }
    );

  it.each(EDITIONS)(
    'takes any shape but a construct or an undead of no more challenge than its level, by %s',
    (edition) => {
      const { monster } = rulesShelf(edition);
      const forms = offered(magi(edition), 'shapechange').map(({ form }) => monster(form!));
      expect(forms.some(({ type }) => type === 'construct' || type === 'undead')).toBe(false);
      expect(Math.max(...forms.map(({ cr }) => cr))).toBeLessThanOrEqual(17);
      expect(forms.length).toBeGreaterThan(100);
      expect(offered(magi(edition), 'shapechange')[0].asks).toBe('nothing');
    }
  );

  it('gives no legendary actions by the older rules, and those of the shape by the newer', () => {
    for (const edition of EDITIONS) {
      const battle = magi(edition);
      shapes(battle, 'shapechange', 'adult-black-dragon');
      const a = fighterIn(battle, 'a');
      const uses = usesOf(battle, a, 'legendary');
      expect(uses.length > 0, edition).toBe(edition === '5.2.1');
      expect(a.creature.legendary === undefined, edition).toBe(edition === '5.1');
    }
  });

  it('has its hit points by the older rules, and temporary ones by the newer, going on without them', () => {
    const older = magi('5.1');
    shapes(older, 'shapechange', 'troll');
    const troll = rulesShelf('5.1').monster('troll').hp;
    expect(fighterIn(older, 'a')).toMatchObject({ hp: 60, tempHp: 0, form: { hp: troll, maxHp: troll } });
    const newer = magi('5.2.1');
    shapes(newer, 'shapechange', 'troll');
    const a = fighterIn(newer, 'a');
    const { hp } = rulesShelf('5.2.1').monster('troll');
    expect(a).toMatchObject({ hp: 60, tempHp: hp, creature: { hp: 60, hitDice: '4d8', type: 'humanoid' } });
    wear(newer, a, hp + 5);
    expect(a).toMatchObject({ hp: 55, form: { id: 'troll' } });
  });

  it('goes on casting its own spells and none of the shape, where that has the voice and the hands for it', () => {
    const more = { actions: [...druid('shapechange').actions!] };
    const [casting] = more.actions;
    if (casting.kind === 'spells')
      casting.spells = [...casting.spells, { spell: 'fire-bolt' }, { spell: 'counterspell' }];
    const casts = (edition: RulesEdition, form: string): (string | undefined)[] => {
      const battle = magi(edition, more);
      shapes(battle, 'shapechange', form);
      return usesOf(battle, nextTurn(battle), 'action').flatMap(({ cast }) => cast?.spell.id ?? []);
    };
    expect(casts('5.1', 'cloud-giant')).toContain('fire-bolt');
    expect(casts('5.1', 'brown-bear')).not.toContain('fire-bolt');
    expect(casts('5.1', 'mage')).not.toContain('cone-of-cold');
    expect(casts('5.2.1', 'brown-bear')).toContain('fire-bolt');
  });

  it('has a voice in a shape that has none by the newer rules, and not by the older', () => {
    const voiceless = (edition: RulesEdition, form: string): boolean => {
      const battle = magi(edition);
      shapes(battle, 'shapechange', form);
      return fighterIn(battle, 'a').creature.mute === true;
    };
    for (const form of ['ettercap', 'chuul']) {
      expect(voiceless('5.1', form), form).toBe(true);
      expect(voiceless('5.2.1', form), form).toBe(false);
    }
    expect(voiceless('5.1', 'cloud-giant')).toBe(false);
  });

  it('takes no shape there is no room for where it stands, whatever room others have', () => {
    for (const edition of EDITIONS) {
      const battle = battleOf(
        [
          ['a', druid('shapechange'), 5, 5],
          ['foe', dummy(), 6, 5],
        ],
        { edition }
      );
      const { monster } = rulesShelf(edition);
      const sizes = offered(battle, 'shapechange').map(({ form }) => monster(form!).size);
      expect(new Set(sizes), edition).toEqual(new Set(['tiny', 'small', 'medium']));
    }
  });

  it('turns into another shape on a later turn, with no more hit points than it had by the older rules', () => {
    const battle = magi('5.1');
    shapes(battle, 'shapechange', 'troll');
    const a = nextTurn(battle);
    wear(battle, a, 40);
    const left = a.form!.hp!;
    const change = (form: string) => {
      nextTurn(battle);
      const use = offered(battle, 'shapechange').find((one) => one.again === 'changes' && one.form === form)!;
      return doByHand(battle, a, { key: use.key }, rolls());
    };
    change('cloud-giant');
    const giant = rulesShelf('5.1').monster('cloud-giant').hp;
    expect(a).toMatchObject({ holding: 'shapechange', form: { id: 'cloud-giant', hp: left, maxHp: giant } });
    change('rat');
    expect(a.form).toMatchObject({ id: 'rat', hp: 1, maxHp: 1 });
    expect(a.hp).toBe(60);
  });

  it('gains no more temporary hit points by another shape, by the newer rules', () => {
    const battle = magi('5.2.1');
    shapes(battle, 'shapechange', 'troll');
    const a = nextTurn(battle);
    a.tempHp = 12;
    const use = offered(battle, 'shapechange').find((one) => one.again === 'changes' && one.form === 'cloud-giant')!;
    doByHand(battle, a, { key: use.key }, rolls());
    expect(a).toMatchObject({ tempHp: 12, form: { id: 'cloud-giant' }, holding: 'shapechange' });
    stopHolding(battle, a);
    expect(a).toMatchObject({ tempHp: 0, form: undefined });
  });

  it('has nothing to turn into another shape once it is over', () => {
    const battle = magi('5.2.1');
    shapes(battle, 'shapechange', 'troll');
    stopHolding(battle, nextTurn(battle));
    expect(offered(battle, 'shapechange').filter((one) => one.again)).toEqual([]);
  });

  it('goes on between fights for the hour it lasts', () => {
    for (const edition of EDITIONS) {
      const battle = magi(edition);
      shapes(battle, 'shapechange', 'troll');
      const a = fighterIn(battle, 'a');
      clearAfterFight(battle.fighters, battle.standing);
      expect(a.form?.id, edition).toBe('troll');
      wearBetweenFights(battle, 599, rolls());
      expect(a.form?.id, edition).toBe('troll');
      wearBetweenFights(battle, 1, rolls());
      expect(a.form, edition).toBeUndefined();
    }
  });
});

describe('a shape somebody was turned into, with no fight on', () => {
  it('may be ended by whoever concentrates on it, though there is nothing else to do in it', () => {
    const battle = battleOf([['a', druid('polymorph'), 5, 5]], { edition: '5.1' });
    shapes(battle, 'polymorph', 'brown-bear', ['a']);
    const a = fighterIn(battle, 'a');
    a.holding = undefined;
    expect(hasAsides(a)).toBe(false);
    a.holding = 'polymorph';
    expect(hasAsides(a)).toBe(true);
    doAside(battle, a, { key: HAND_UNHOLD }, rolls());
    expect(a.form).toBeUndefined();
  });

  it('may be changed for another by one that turned itself', () => {
    const battle = battleOf([['a', druid('shapechange'), 5, 5]], { edition: '5.1' });
    shapes(battle, 'shapechange', 'brown-bear');
    const a = fighterIn(battle, 'a');
    const use = asideUsesOf(battle, a).find((one) => one.again === 'changes' && one.form === 'wolf')!;
    doAside(battle, a, { key: use.key }, rolls());
    expect(a.form?.id).toBe('wolf');
  });

  it('may be left by one an animal shapes spell turned, by the newer rules', () => {
    const battle = battleOf(
      [
        ['a', druid('animal-shapes'), 5, 5],
        ['b', tensed(), 7, 5],
      ],
      { edition: '5.2.1' }
    );
    const b = fighterIn(battle, 'b');
    expect(hasAsides(b)).toBe(false);
    shapes(battle, 'animal-shapes', 'wolf', ['b']);
    expect(hasAsides(b)).toBe(true);
    const back = asideUsesOf(battle, b).find(({ name }) => name === 'regain-form')!;
    doAside(battle, b, { key: back.key }, rolls());
    expect(b.form).toBeUndefined();
  });
});

describe('true polymorph', () => {
  const fight = (edition: RulesEdition, foe = tensed({ cr: 6 }), over: Partial<Creature> = {}): Battle =>
    battleOf(
      [
        ['a', druid('true-polymorph', 17, over), 5, 5],
        ['foe', foe, 7, 5],
        ['foe2', tensed(), 12, 5],
      ],
      { edition }
    );

  it.each(EDITIONS)('is cast one of three ways, each with the shapes there are for it, by %s', (edition) => {
    const uses = offered(fight(edition), 'true-polymorph');
    const of = (how: string): HandUse[] => uses.filter((one) => one.how === how);
    expect(new Set(uses.map(({ how }) => how))).toEqual(new Set(['into-creature', 'into-thing', 'out-of-thing']));
    const { monster } = rulesShelf(edition);
    const kinds = new Set(of('into-creature').map(({ form }) => monster(form!).type));
    expect(kinds.has('undead') && kinds.has('construct') && kinds.has('dragon')).toBe(true);
    expect(of('into-thing').map(({ form }) => form)).toContain('thing-medium-iron');
    expect(of('into-thing').map(({ form }) => form)).not.toContain('thing-large-iron');
    const called = of('out-of-thing').map(({ form }) => monster(form!));
    expect(Math.max(...called.map(({ cr }) => cr))).toBe(9);
    expect(called.some(({ size }) => size === 'huge' || size === 'gargantuan')).toBe(false);
    expect(of('out-of-thing')[0]).toMatchObject({ asks: 'place', isCalled: true });
  });

  it('leaves whom it turns its hit points and hit dice by the newer rules, and neither its kind nor its mind', () => {
    const battle = fight('5.2.1');
    shapes(battle, 'true-polymorph', 'troll', ['foe'], rolls([2, 20]), 'into-creature');
    const { creature, hp, tempHp } = fighterIn(battle, 'foe');
    const troll = rulesShelf('5.2.1').monster('troll');
    expect(creature).toMatchObject({ type: 'giant', hp: 40, hitDice: '6d8', scores: troll.scores });
    expect([hp, tempHp]).toEqual([40, troll.hp]);
  });

  it.each(EDITIONS)('turns one into a thing that does nothing, and back once that is broken, by %s', (edition) => {
    const battle = fight(edition);
    const beats = shapes(battle, 'true-polymorph', 'thing-medium-stone', ['foe'], rolls([2, 20]), 'into-thing');
    const foe = fighterIn(battle, 'foe');
    expect(told(beats, 'shape')).toMatchObject([{ who: 'foe', into: 'thing-medium-stone' }]);
    expect(foe.creature).toMatchObject({ ac: 17, speed: { walk: 0 } });
    expect(foe.form).toMatchObject({ thing: true, hp: 18, maxHp: 18 });
    expect(usesOf(battle, foe, 'action')).toEqual([]);
    hurt(battle, foe, [{ amount: 9, type: 'psychic' }], { name: 'Mind' }, rolls());
    expect(foe.form?.hp).toBe(18);
    hurt(battle, foe, [{ amount: 30, type: 'bludgeoning' }], { name: 'Hammer' }, rolls());
    expect(foe).toMatchObject({ hp: 40, form: undefined });
    expect(foe.effects.some(({ condition }) => condition === 'incapacitated')).toBe(false);
  });

  it.each(EDITIONS)('has one turned into a thing concentrate on nothing any more, by %s', (edition) => {
    const battle = fight(edition);
    const foe = fighterIn(battle, 'foe');
    foe.holding = 'bless';
    shapes(battle, 'true-polymorph', 'thing-medium-stone', ['foe'], rolls([2, 20]), 'into-thing');
    expect(foe.holding).toBeUndefined();
  });

  it('has a fight over with a foe turned into a thing for as long as that lasts', () => {
    const battle = fight('5.2.1');
    fighterIn(battle, 'foe2').dead = true;
    expect(winnerOf(battle)).toBeNull();
    shapes(battle, 'true-polymorph', 'thing-medium-stone', ['foe'], rolls([2, 20]), 'into-thing');
    expect(winnerOf(battle)).toBe('party');
    fighterIn(battle, 'foe').effects.find(({ shapes: one }) => one)!.turns = 5;
    expect(winnerOf(battle)).toBeNull();
  });

  it.each(EDITIONS)('makes a creature out of a thing that fights beside its caster, by %s', (edition) => {
    const battle = fight(edition);
    const beats = shapes(battle, 'true-polymorph', 'troll', [], rolls(), 'out-of-thing');
    const [{ as }] = told(beats, 'summon');
    const troll = fighterIn(battle, as);
    expect(troll).toMatchObject({ side: 'party', calledBy: 'a', follows: true, creature: { id: 'troll' } });
    expect(troll.initiative).toBeLessThan(fighterIn(battle, 'a').initiative);
    stopHolding(battle, fighterIn(battle, 'a'));
    expect(troll.dead).toBe(true);
  });

  it.each(EDITIONS)('lasts till it is dispelled once it is held to its end, by %s', (edition) => {
    const battle = fight(edition);
    shapes(battle, 'true-polymorph', 'rat', ['foe'], rolls([2, 20]), 'into-creature');
    const beats = wearBetweenFights(battle, 600, rolls());
    expect(told(beats, 'outlasts')).toEqual([{ is: 'outlasts', who: 'a', spell: 'true-polymorph' }]);
    const foe = fighterIn(battle, 'foe');
    expect(foe.form?.id).toBe('rat');
    expect(fighterIn(battle, 'a').holding).toBeUndefined();
    stopHolding(battle, fighterIn(battle, 'a'));
    wearBetweenFights(battle, 5000, rolls());
    expect(foe.form?.id).toBe('rat');
    expect(foe.effects.find(({ shapes: one }) => one)).not.toHaveProperty('turns');
  });

  it('leaves a creature made out of a thing at nobody’s command once it lasts so', () => {
    const battle = fight('5.2.1');
    const [{ as }] = told(shapes(battle, 'true-polymorph', 'troll', [], rolls(), 'out-of-thing'), 'summon');
    wearBetweenFights(battle, 600, rolls());
    const troll = fighterIn(battle, as);
    expect(troll).toMatchObject({ side: 'party', calledBy: undefined, follows: undefined });
    expect(troll.dead).toBeFalsy();
  });

  it('casts nothing in the shape of a mage by the newer rules, and what that casts by the older', () => {
    for (const edition of EDITIONS) {
      const battle = fight(edition);
      shapes(battle, 'true-polymorph', 'mage', ['a'], rolls(), 'into-creature');
      const casts = usesOf(battle, nextTurn(battle), 'action').filter(({ cast }) => cast);
      expect(casts.length > 0, edition).toBe(edition === '5.1');
    }
  });

  it('has the legendary actions of the shape by the newer rules alone, and goes on without its temporary hit points', () => {
    for (const edition of EDITIONS) {
      const battle = battleOf([['a', druid('true-polymorph'), 5, 5]], { edition });
      shapes(battle, 'true-polymorph', 'adult-black-dragon', ['a'], rolls(), 'into-creature');
      const a = fighterIn(battle, 'a');
      expect(usesOf(battle, a, 'legendary').length > 0, edition).toBe(edition === '5.2.1');
      const { hp } = rulesShelf(edition).monster('adult-black-dragon');
      wear(battle, a, hp + 5);
      expect(a.hp, edition).toBe(55);
      expect(a.form?.id, edition).toBe(edition === '5.2.1' ? 'adult-black-dragon' : undefined);
    }
  });
});
