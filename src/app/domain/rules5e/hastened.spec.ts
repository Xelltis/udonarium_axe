import { type Battle, type Beat, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { doAside } from '@axe/domain/rules5e/casting-aside';
import { takeStep } from '@axe/domain/rules5e/choose';
import { feetLeft, speedOf } from '@axe/domain/rules5e/conditions';
import { GRAPPLE, UNARMED } from '@axe/domain/rules5e/grappling';
import { doByHand, type HandUse, handUsesOf } from '@axe/domain/rules5e/hand';
import { bring, grant } from '@axe/domain/rules5e/harm';
import { LETHARGY } from '@axe/domain/rules5e/hastened';
import { potionFor } from '@axe/domain/rules5e/potions-aside';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { letDown } from '@axe/domain/rules5e/standing-settle';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf, wholeOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const HARDY = { hp: 200 };

/** One whose own action begins two blows with its club. */
const TWICE: Creature = dummy({
  ...HARDY,
  actions: [{ kind: 'multi', name: 'Multiattack', text: '', steps: [{ of: ['Club'], times: 2 }] }, ...dummy().actions!],
});

interface Hastened {
  battle: Battle;
  mage: Fighter;
  one: Fighter;
  foe: Fighter;
  beats: Beat[];
}

/** One a mage has hastened, its turn begun, beside a foe or so many cells off it. */
function hastened(edition: RulesEdition, creature: Creature = dummy(HARDY), off = 1): Hastened {
  const battle = battleOf(
    [
      ['mage', casterOf({ haste: 3, bless: 1 }, HARDY), 3, 5],
      ['one', creature, 5, 5],
      ['foe', dummy(HARDY), 5 + off, 5],
    ],
    { edition }
  );
  const [mage, one, foe] = battle.fighters;
  const use = usesOf(battle, mage, 'action').find(({ cast }) => cast?.spell.id === 'haste')!;
  const beats = perform(battle, mage, use, { targets: ['one'] }, rolls());
  endTurn(battle, mage, rolls());
  beginTurn(battle, one, rolls());
  return { battle, mage, one, foe, beats };
}

const under = ({ effects }: Fighter, name: string) => effects.filter((one) => one.name === name);
const readyIn = (battle: Battle, who: Fighter): string[] =>
  handUsesOf(battle, who)
    .filter(({ isReady }) => isReady)
    .map(({ key }) => key);
const useIn = (battle: Battle, who: Fighter, key: string): HandUse | undefined =>
  handUsesOf(battle, who).find((use) => use.key === key);
const hand = (battle: Battle, who: Fighter, key: string, targets?: string[]) =>
  doByHand(battle, who, { key, ...(targets ? { targets } : {}) }, rolls([1, 20], [1, 20]));

describe('being hastened', () => {
  it.each(EDITIONS)(
    'doubles the speed, wards it better and has it make Dexterity saves the better, by %s',
    (edition) => {
      const { battle, one } = hastened(edition);
      expect(speedOf(battle, one)).toBe(60);
      const modeOf = (ability: 'dex' | 'con') => {
        const { beat } = rollSave(battle, one, ability, 10, { name: 'x', by: 'foe' }, rolls());
        return beat.is === 'save' && beat.roll.mode;
      };
      expect([modeOf('dex'), modeOf('con')]).toEqual(['advantage', 'plain']);
    }
  );

  it.each(EDITIONS)('lets it run and slip away with the action more, its own left to it, by %s', (edition) => {
    const { battle, one } = hastened(edition);
    expect(useIn(battle, one, 'action/plain/dash')?.hurried).toBe(true);
    expect(useIn(battle, one, 'action/plain/dodge')?.hurried).toBeUndefined();
    hand(battle, one, 'action/plain/dash');
    expect([one.spent.action, one.spent.hasted, feetLeft(battle, one)]).toEqual([undefined, true, 120]);
    expect(useIn(battle, one, 'action/plain/slip')?.hurried).toBeUndefined();
    hand(battle, one, 'action/plain/slip');
    expect(one.spent.action).toBe(true);
    expect(readyIn(battle, one).filter((key) => key.startsWith('action/'))).toEqual([]);
  });

  it.each(EDITIONS)(
    'leaves it to run and hide, and nothing else of that kind, once its action is spent, by %s',
    (edition) => {
      const { battle, one } = hastened(edition);
      hand(battle, one, 'action/plain/dodge');
      const plain = readyIn(battle, one).filter((key) => key.startsWith('action/plain/'));
      expect(plain).toEqual(['action/plain/slip', 'action/plain/dash', 'action/plain/hide']);
    }
  );

  it.each(EDITIONS)('uses what its party carries with the action more, by %s', (edition) => {
    const { battle, one } = hastened(edition);
    battle.goods = { acid: 2, caltrops: 1 };
    hand(battle, one, 'action/plain/dodge');
    const gear = readyIn(battle, one).filter((key) => key.includes('/gear/'));
    expect(gear).toEqual(['action/gear/acid/throw', 'action/gear/caltrops/lay']);
    hand(battle, one, 'action/gear/acid/throw', ['foe']);
    expect([one.spent.hasted, battle.goods.acid]).toEqual([true, 1]);
    expect(readyIn(battle, one).filter((key) => key.startsWith('action/'))).toEqual([]);
  });

  it.each(EDITIONS)('strikes one blow with the action more, before or after its own, by %s', (edition) => {
    const { battle, one } = hastened(edition, TWICE);
    const ahead = useIn(battle, one, 'action/hurried/Club');
    expect([ahead?.hurried, ahead?.times, ahead?.isReady]).toEqual(['ahead', 1, true]);
    expect(useIn(battle, one, 'action/blow/Club')?.times).toBe(2);
    hand(battle, one, 'action/hurried/Club', ['foe']);
    expect([one.spent.hasted, one.spent.action]).toEqual([true, undefined]);
    expect(readyIn(battle, one)).not.toContain('action/hurried/Club');
    hand(battle, one, 'action/blow/Club', ['foe']);
    hand(battle, one, 'action/blow/Club', ['foe']);
    expect(readyIn(battle, one)).not.toContain('action/blow/Club');

    const other = hastened(edition, TWICE);
    hand(other.battle, other.one, 'action/blow/Club', ['foe']);
    expect(useIn(other.battle, other.one, 'action/blow/Club')?.hurried).toBeUndefined();
    hand(other.battle, other.one, 'action/blow/Club', ['foe']);
    expect(useIn(other.battle, other.one, 'action/blow/Club')?.hurried).toBe(true);
    hand(other.battle, other.one, 'action/blow/Club', ['foe']);
    expect(readyIn(other.battle, other.one)).not.toContain('action/blow/Club');
  });

  it.each(EDITIONS)('strikes what a blow of several is given up for as that action alone, by %s', (edition) => {
    const [club] = dummy().actions!;
    const tail = { ...club, name: 'Tail' } as typeof club;
    const several = {
      kind: 'multi',
      name: 'Multiattack',
      text: '',
      steps: [{ of: ['Club'], times: 2 }],
      swap: { of: ['Tail'] },
    } as typeof club;
    const { battle, one } = hastened(edition, dummy({ ...HARDY, actions: [club, tail, several] }));
    const uses = usesOf(battle, one, 'action');
    const tails = uses.filter(({ action }) => action.name === 'Tail');
    expect(tails.map((use) => [!!use.hurried, wholeOf(one, uses, use)?.action.name])).toEqual([
      [false, 'Multiattack'],
      [true, undefined],
    ]);
  });

  it('takes hold of nobody with the action more by the older rules, and may by the newer', () => {
    const grapples = EDITIONS.map((edition) => {
      const { battle, one } = hastened(edition);
      const isThere = () => usesOf(battle, one, 'action').some(({ action }) => action.name === GRAPPLE);
      const before = isThere();
      hand(battle, one, 'action/plain/dodge');
      return [before, isThere()];
    });
    expect(grapples).toEqual([
      [true, false],
      [true, true],
    ]);
  });

  it('strikes with a weapon alone by the older rules', () => {
    const club = dummy().actions![0];
    const bolt = { ...club, name: 'Bolt', spell: true } as typeof club;
    const struck = EDITIONS.map((edition) => {
      const { battle, one } = hastened(edition, dummy({ actions: [club, bolt] }));
      hand(battle, one, 'action/plain/dodge');
      return usesOf(battle, one, 'action').flatMap(({ action }) => (action.kind === 'attack' ? [action.name] : []));
    });
    expect(struck).toEqual([
      ['Club', UNARMED],
      ['Club', 'Bolt', UNARMED],
    ]);
  });

  it.each(EDITIONS)('has one left to itself run on with the action more where nobody is near, by %s', (edition) => {
    const { battle, one } = hastened(edition, dummy(HARDY), 14);
    one.spent.action = true;
    const beats: Beat[] = [];
    for (let step = takeStep(battle, one, rolls()); step; step = takeStep(battle, one, rolls())) beats.push(...step);
    expect(beats.filter((beat) => beat.is === 'use' && beat.name === 'Dash')).toHaveLength(1);
    expect(one.spent.hasted).toBe(true);
  });
});

describe('what being hastened leaves', () => {
  /** What one worn out can do as a turn of its own goes on: move, act, take a bonus action, react. */
  const ableIn = (battle: Battle, one: Fighter) => [speedOf(battle, one), usesOf(battle, one, 'action').length > 0];

  it('has it neither move nor act till its next turn is over, though not incapacitated, by the older rules', () => {
    const { battle, mage, one } = hastened('5.1');
    endTurn(battle, one, rolls());
    battle.turn = 'mage';
    const beats = letDown(battle, mage, rolls());
    expect(beats).toContainEqual({ is: 'boon', who: 'one', name: LETHARGY, on: true });
    expect(under(one, LETHARGY)[0]).toMatchObject({ boon: { oneOf: 'nothing' }, until: 'targetEnd' });
    beginTurn(battle, one, rolls());
    expect([speedOf(battle, one), feetLeft(battle, one), readyIn(battle, one)]).toEqual([0, 0, []]);
    expect(takeStep(battle, one, rolls())).toBeNull();
    endTurn(battle, one, rolls());
    expect(under(one, LETHARGY)).toEqual([]);
    beginTurn(battle, one, rolls());
    expect(ableIn(battle, one)).toEqual([30, true]);
  });

  it('has it incapacitated with a speed of 0 till its next turn is over by the newer rules', () => {
    const { battle, mage, one } = hastened('5.2.1');
    endTurn(battle, one, rolls());
    battle.turn = 'mage';
    const beats = letDown(battle, mage, rolls());
    const told = { is: 'condition', who: 'one', name: LETHARGY, condition: 'incapacitated' };
    expect(beats).toContainEqual({ ...told, on: true });
    beginTurn(battle, one, rolls());
    expect(ableIn(battle, one)).toEqual([0, false]);
    expect(endTurn(battle, one, rolls())).toContainEqual({ ...told, on: false });
    beginTurn(battle, one, rolls());
    expect(ableIn(battle, one)).toEqual([30, true]);
  });

  it.each(EDITIONS)('lasts through the turn after, where it is over in a turn of its own, by %s', (edition) => {
    const { battle, mage, one } = hastened(edition);
    letDown(battle, mage, rolls());
    expect(ableIn(battle, one)[0]).toBe(0);
    endTurn(battle, one, rolls());
    beginTurn(battle, one, rolls());
    expect(speedOf(battle, one)).toBe(0);
    endTurn(battle, one, rolls());
    expect(under(one, LETHARGY)).toEqual([]);
  });

  it.each(EDITIONS)('comes as its time runs out on a turn of its own, and lasts through the next, by %s', (edition) => {
    const { battle, one } = hastened(edition);
    const on = under(one, 'haste')[0];
    on.from = 'one';
    on.turns = 1;
    endTurn(battle, one, rolls());
    expect(under(one, LETHARGY)).toHaveLength(1);
    beginTurn(battle, one, rolls());
    expect(speedOf(battle, one)).toBe(0);
    endTurn(battle, one, rolls());
    expect(under(one, LETHARGY)).toEqual([]);
  });

  it.each(EDITIONS)('comes as its caster is put to sleep, by %s', (edition) => {
    const { battle, one, mage } = hastened(edition);
    bring(battle, mage, { is: 'unconscious' }, { name: 'sleep', by: 'foe' });
    expect(under(one, 'haste')).toEqual([]);
    expect(under(one, LETHARGY)).toHaveLength(1);
  });

  it('has it let go of what it concentrates on by the newer rules alone', () => {
    const held = EDITIONS.map((edition) => {
      const { battle, mage, one, foe } = hastened(edition);
      one.holding = 'bless';
      foe.effects.push({ name: 'bless', from: 'one', held: true, boon: { rolls: '+1d4' } });
      letDown(battle, mage, rolls());
      return [one.holding, under(foe, 'bless').length];
    });
    expect(held).toEqual([
      ['bless', 1],
      [undefined, 0],
    ]);
  });

  it('does not come as it is cast on the same one again, nor stay between fights', () => {
    const { battle, mage, one } = hastened('5.1');
    grant(
      battle,
      one,
      { speedTimes: 2, leaves: 'still' },
      { name: 'haste', by: 'mage', turns: 10, held: true },
      rolls()
    );
    expect(under(one, LETHARGY)).toEqual([]);
    letDown(battle, mage, rolls());
    one.effects = one.effects.filter(({ name }) => name === LETHARGY);
    expect(one.effects).toHaveLength(1);
    wearBetweenFights(battle, 5, rolls());
    expect(one.effects).toEqual([]);
  });

  it('keeps no speed from one whose speed no magic lessens, though it does nothing else', () => {
    const { battle, mage, one } = hastened('5.2.1');
    one.effects.push({ name: 'freedom-of-movement', from: 'one', boon: { unbound: 'all' } });
    letDown(battle, mage, rolls());
    expect(ableIn(battle, one)).toEqual([30, false]);
  });
});

describe('a potion of speed', () => {
  it.each(EDITIONS)('does what the spell does, wearing out who drank it by the older rules alone, by %s', (edition) => {
    const battle = battleOf([['one', dummy(HARDY), 5, 5]], { edition, pouch: { 'potion-of-speed': 1 } });
    const one = fighterIn(battle, 'one');
    doAside(battle, one, potionFor(battle, one, 'potion-of-speed')!.order, rolls());
    const on = one.effects.find(({ boon }) => boon?.extraAttack);
    expect(on?.boon).toMatchObject({ ac: 2, speedTimes: 2, savesWell: ['dex'], extraAttack: true });
    expect([on?.held, on?.turns]).toEqual([undefined, 10]);
    one.spent = freshTurn();
    on!.fresh = undefined;
    on!.turns = 1;
    endTurn(battle, one, rolls());
    expect(one.effects.map(({ name }) => name)).toEqual(edition === '5.1' ? [LETHARGY] : []);
  });
});
