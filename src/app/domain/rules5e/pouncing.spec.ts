import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { feetBetween, GROUND } from '@axe/domain/rules5e/battle-ground';
import { bestPlan, takeStep, temperOf } from '@axe/domain/rules5e/choose';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { cellsToPutAt, doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import type { CreatureAction, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { battleOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const LEAP = 'action/deed/Deadly Leap';
const COLS = 20;
const at = (col: number, row: number): number => row * COLS + col;

type Placed = Parameters<typeof battleOf>[0][number];

/** A bulette in the open, with somebody so many cells off to its right. */
function hunt(edition: RulesEdition, col: number, more: Placed[] = [], prey = dummy({ hp: 200 })): Battle {
  return battleOf([['me', rulesShelf(edition).monster('bulette'), 2, 5], ['foe1', prey, col, 5], ...more], { edition });
}
const walks = (beats: readonly Beat[] | null, who: string) =>
  (beats ?? []).flatMap((beat) => (beat.is === 'walk' && beat.who === who ? [beat] : []));
const saves = (beats: readonly Beat[] | null) => (beats ?? []).flatMap((beat) => (beat.is === 'save' ? [beat] : []));

describe('a leap onto others', () => {
  it('comes down only where somebody is, no farther than it goes and no nearer than it has to', () => {
    const put = (edition: RulesEdition, col: number): number[] => {
      const battle = hunt(edition, col);
      const me = fighterIn(battle, 'me');
      expect(handUsesOf(battle, me)).toContainEqual(expect.objectContaining({ key: LEAP, asks: 'place' }));
      return cellsToPutAt(battle, me, LEAP);
    };
    expect(put('5.2.1', 5)).toEqual([at(4, 4), at(5, 4), at(4, 5), at(5, 5)]);
    expect(put('5.2.1', 7)).toEqual([]);
    expect(put('5.1', 5)).toEqual([at(5, 4), at(5, 5)]);
    expect(put('5.1', 9)).toEqual([at(8, 4), at(8, 5)]);
  });

  it('takes five feet of moving by the newer rules, and as many as it leaps by the older', () => {
    const feet = (['5.1', '5.2.1'] as const).map((edition) => {
      const battle = hunt(edition, 5);
      const me = fighterIn(battle, 'me');
      const beats = doByHand(battle, me, { key: LEAP, at: at(5, 5) }, rolls());
      expect(walks(beats, 'me')).toEqual([expect.objectContaining({ how: 'leap' })]);
      expect([me.at, me.spent.action]).toEqual([at(5, 5), true]);
      return me.spent.feet;
    });
    expect(feet).toEqual([15, 5]);
  });

  it('is asked by the older rules of whichever of two abilities is the better, and throws down whoever fails', () => {
    const battle = hunt('5.1', 5, [['foe2', dummy({ hp: 200, saves: [0, 5, 0, 0, 0, 0] }), 6, 6]]);
    const [me, one, two] = ['me', 'foe1', 'foe2'].map((id) => fighterIn(battle, id));
    const beats = doByHand(battle, me, { key: LEAP, at: at(5, 5) }, rolls());
    expect(saves(beats).map(({ who, ability, made }) => [who, ability, made])).toEqual([
      ['foe1', 'str', false],
      ['foe2', 'dex', true],
    ]);
    expect([hasCondition(one, 'prone'), hasCondition(two, 'prone')]).toEqual([true, false]);
    expect(dealtTo(beats ?? [], 'foe1')).toEqual({ bludgeoning: 16, slashing: 16 });
    expect(dealtTo(beats ?? [], 'foe2')).toEqual({ bludgeoning: 8, slashing: 8 });
    expect([one.at, two.at]).toEqual([at(5, 5), at(7, 7)]);
    expect(walks(beats, 'foe2')).toEqual([expect.objectContaining({ how: 'pushed', way: [at(6, 6), at(7, 7)] })]);
  });

  it('drives one out to where nobody is, clear of what a spell left, or down where it is with nowhere to go', () => {
    const out = (set: (battle: Battle) => void): [number, boolean] => {
      const battle = hunt('5.1', 5);
      set(battle);
      const [me, foe] = [fighterIn(battle, 'me'), fighterIn(battle, 'foe1')];
      doByHand(
        battle,
        me,
        { key: LEAP, at: at(5, 5) },
        rolls([4, 6], [4, 6], [4, 6], [4, 6], [4, 6], [4, 6], [20, 20])
      );
      return [foe.at, hasCondition(foe, 'prone')];
    };
    const wallAt = (battle: Battle, ...cells: number[]) =>
      cells.forEach((cell) => (battle.ground.cells[cell] |= GROUND.solid));
    expect(out(() => undefined)).toEqual([at(4, 4), false]);
    expect(out((battle) => wallAt(battle, at(4, 4)))).toEqual([at(5, 4), false]);
    expect(
      out((battle) => {
        const spell = { spell: 'spike-growth', from: 'me', level: 2, dc: 13, bonus: 5, plus: 0, turns: 10 };
        battle.standing.push({ ...spell, centre: at(4, 4), cells: [at(4, 4), at(5, 4), at(6, 4), at(4, 6)] });
      })
    ).toEqual([at(4, 5), false]);
    const about = [at(4, 4), at(5, 4), at(6, 4), at(4, 5), at(4, 6)];
    expect(
      out((battle) => {
        fighterIn(battle, 'me').at = at(9, 5);
        wallAt(battle, ...about);
      })
    ).toEqual([at(5, 5), true]);
  });

  it('pushes whoever makes the save straight off it by the newer rules', () => {
    const battle = hunt('5.2.1', 5);
    const [me, foe] = [fighterIn(battle, 'me'), fighterIn(battle, 'foe1')];
    const beats = doByHand(battle, me, { key: LEAP, at: at(4, 5) }, rolls([6, 12], [6, 12], [6, 12], [20, 20]));
    expect([foe.at, hasCondition(foe, 'prone')]).toEqual([at(6, 4), false]);
    expect(dealtTo(beats ?? [], 'foe1')).toEqual({ bludgeoning: 9 });
  });

  it('is nothing on one too large for it by the newer rules, nor past a wall', () => {
    const huge = hunt('5.2.1', 5, [], { ...dummy(), size: 'huge' });
    expect(cellsToPutAt(huge, fighterIn(huge, 'me'), LEAP)).toEqual([]);
    const older = hunt('5.1', 5, [], { ...dummy(), size: 'huge' });
    expect(cellsToPutAt(older, fighterIn(older, 'me'), LEAP)).not.toEqual([]);
    const walled = hunt('5.2.1', 6);
    for (let row = 0; row < COLS; row++) walled.ground.cells[at(4, row)] |= GROUND.solid;
    expect(cellsToPutAt(walled, fighterIn(walled, 'me'), LEAP)).toEqual([]);
  });

  it('does nothing to anybody where it is caught hold of as it leaps off', () => {
    const grips = { conditions: [{ is: 'grappled', escape: 14 }] } as const;
    const arm = { kind: 'attack', name: 'Tentacle', text: '', to: 'melee', bonus: 20, reach: 5, hit: { ...grips } };
    const battle = hunt('5.2.1', 5, [['foe2', { ...dummy(), actions: [arm as unknown as CreatureAction] }, 2, 4]]);
    const me = fighterIn(battle, 'me');
    const beats = doByHand(battle, me, { key: LEAP, at: at(5, 5) }, rolls());
    expect([me.at, hasCondition(me, 'grappled')]).toEqual([at(2, 5), true]);
    expect(saves(beats)).toEqual([]);
    expect((beats ?? []).filter((beat) => beat.is === 'use' && beat.who === 'me')).toEqual([]);
  });

  it('does nothing to anybody where it comes down dead', () => {
    const battle = hunt('5.2.1', 5);
    const me = fighterIn(battle, 'me');
    me.hp = 1;
    const fire = { spell: 'wall-of-fire', from: 'foe1', level: 4, dc: 15, bonus: 7, plus: 4, turns: 10 };
    battle.standing.push({ ...fire, cells: [at(5, 5)], centre: at(5, 5) });
    const beats = doByHand(battle, me, { key: LEAP, at: at(5, 5) }, rolls());
    expect([me.at, me.hp, saves(beats).filter(({ who }) => who === 'foe1')]).toEqual([at(5, 5), 0, []]);
  });

  it('is what one that plays for itself does to several at once, going nearer first where it has the feet for both', () => {
    const crowd: Placed[] = [
      ['foe2', dummy({ hp: 200 }), 11, 5],
      ['foe3', dummy({ hp: 200 }), 10, 6],
      ['foe4', dummy({ hp: 200 }), 11, 6],
    ];
    const battle = hunt('5.2.1', 10, crowd);
    const me = fighterIn(battle, 'me');
    const plan = bestPlan(battle, me, 'action', 40, temperOf(me));
    expect(plan).toMatchObject({ use: { action: { name: 'Deadly Leap' } }, aim: { at: at(10, 5) } });
    const walked = takeStep(battle, me, rolls());
    expect(walks(walked, 'me')).toHaveLength(1);
    expect(feetBetween(battle.ground.grid, me, { at: at(10, 5), span: 2 })).toBeLessThanOrEqual(15);
    const beats = takeStep(battle, me, rolls());
    expect(me.at).toBe(at(10, 5));
    expect(new Set(saves(beats).map(({ who }) => who)).size).toBe(4);
  });

  it('is nothing one that plays for itself thinks of with the feet for it spent on the way', () => {
    const battle = hunt('5.2.1', 10);
    const me = fighterIn(battle, 'me');
    const least = feetBetween(battle.ground.grid, me, fighterIn(battle, 'foe1')) - 15;
    const chosen = (feet: number) => bestPlan(battle, me, 'action', feet, temperOf(me), actionOf(me, 'Deadly Leap'));
    me.creature = { ...me.creature, speed: { walk: least + 5 } };
    expect(chosen(least + 5)).not.toBeNull();
    me.creature = { ...me.creature, speed: { walk: least } };
    expect(chosen(least)).toBeNull();
  });
});

const actionOf = (one: Fighter, name: string) => one.creature.actions?.find((action) => action.name === name);

describe('striking again whom a charge brought down', () => {
  const charged = (id: string, feet: number, die: number) => {
    const battle = battleOf(
      [
        ['me', rulesShelf('5.1').monster(id), 1, 5],
        ['foe1', dummy({ hp: 200 }), 8, 5],
      ],
      { edition: '5.1' }
    );
    const me = fighterIn(battle, 'me');
    me.at = at(8 - me.span - feet / 5, 5);
    doByHand(battle, me, { key: 'walk', to: at(8 - me.span, 5) }, rolls());
    const [{ with: by }] = me.creature.traits!.filter(({ does }) => does === 'charge');
    const beats = doByHand(battle, me, { key: `action/blow/${by}`, targets: ['foe1'] }, rolls([15, 20], [die, 20]));
    return { battle, me, foe: fighterIn(battle, 'foe1'), beats };
  };
  const again = (battle: Battle, me: Fighter): boolean[] =>
    handUsesOf(battle, me).flatMap(({ key, isReady }) => (key.startsWith('bonus/blow/') ? [isReady] : []));

  it.each([
    ['lion', 'Pounce'],
    ['warhorse', 'Trampling Charge'],
    ['elephant', 'Trampling Charge'],
  ])('is a bonus action of its own (%s)', (id, name) => {
    const { battle, me, foe } = charged(id, 20, 1);
    if (!hasCondition(foe, 'prone')) foe.effects.push({ name: 'x', from: 'me', condition: 'prone' });
    const [before] = [foe.hp];
    const beats = doByHand(battle, me, { key: `bonus/blow/${name}`, targets: ['foe1'] }, rolls([15, 20], [15, 20]));
    expect(beats?.some((beat) => beat.is === 'attack' && beat.name === name)).toBe(true);
    expect(foe.hp).toBeLessThan(before);
    expect([me.spent.bonus, again(battle, me)]).toEqual([true, [false]]);
  });

  it('is nothing after a shorter run, on one still on its feet, or on somebody else', () => {
    const short = charged('lion', 15, 1);
    short.foe.effects.push({ name: 'x', from: 'me', condition: 'prone' });
    const order = { key: 'bonus/blow/Pounce', targets: ['foe1'] };
    expect(doByHand(short.battle, short.me, order, rolls())).toBeNull();
    const { battle, me, foe } = charged('lion', 20, 1);
    foe.effects = [];
    expect(doByHand(battle, me, order, rolls())).toBeNull();
    foe.effects.push({ name: 'x', from: 'me', condition: 'prone' });
    me.spent.charged = 'foe2';
    expect(doByHand(battle, me, order, rolls())).toBeNull();
    me.spent.charged = 'foe1';
    expect(doByHand(battle, me, order, rolls())).not.toBeNull();
  });

  it('leaves the stomp of an elephant to those who are prone', () => {
    const { battle, me, foe } = charged('elephant', 0, 20);
    me.spent.action = undefined;
    foe.effects = [];
    const order = { key: 'action/blow/Stomp', targets: ['foe1'] };
    expect(doByHand(battle, me, order, rolls())).toBeNull();
    foe.effects.push({ name: 'x', from: 'me', condition: 'prone' });
    expect(doByHand(battle, me, order, rolls())).not.toBeNull();
  });
});
