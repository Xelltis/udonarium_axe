import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { GROUND, groundIs } from '@axe/domain/rules5e/battle-ground';
import { saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { takeStep } from '@axe/domain/rules5e/choose';
import { canSee } from '@axe/domain/rules5e/conditions';
import { gripOf } from '@axe/domain/rules5e/grips';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { blowOfStaff } from '@axe/domain/rules5e/weapons';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const POWER = 'staff-of-power';
const MAGI = 'staff-of-the-magi';
const CHARMING = 'staff-of-charming';
const INSECTS = 'staff-of-swarming-insects';
const STORMS = 'staff-of-thunder-and-lightning';
const WOODS = 'staff-of-the-woodlands';
const HIGH = [20, 20] as const;
const LOW = [1, 20] as const;

type Placed = readonly [string, Creature, number, number];

/** One who holds a staff, of the ninth level, with others about, on open country where that is asked for. */
function holding(
  staff: string,
  edition: RulesEdition,
  others: readonly Placed[],
  { role = 'wizard', outdoors = false }: { role?: AdventurerRole; outdoors?: boolean } = {}
) {
  const { spells } = rulesShelf(edition);
  const me = withGear(adventurerOf(role, 9, edition, { spells, seed: 'staffs' }), [staff], edition);
  const battle: Battle = battleOf([['me', { ...me, hp: 900 }, 5, 5], ...others], { edition });
  if (outdoors) battle.ground = { ...battle.ground, outdoors: true };
  const holder = fighterIn(battle, 'me');
  holder.grip = [staff];
  return { battle, me: holder, one: (id: string) => fighterIn(battle, id) };
}

const stout = (over: Partial<Creature> = {}): Creature => dummy({ hp: 900, ac: 5, ...over });
const lostBy = ({ maxHp, hp }: Fighter): number => maxHp - hp;
const has = (one: Fighter, condition: string): boolean => one.effects.some((each) => each.condition === condition);
const keysOf = (battle: Battle, me: Fighter, part: RegExp): string[] =>
  handUsesOf(battle, me)
    .filter(({ key, isReady }) => isReady && part.test(key))
    .map(({ key }) => key);

describe.each(EDITIONS)('breaking a staff, by the %s rules', (edition) => {
  const isOlder = edition === '5.1';
  const crowd: readonly Placed[] = [
    ['foe-near', stout(), 7, 5],
    ['foe-mid', stout(), 9, 5],
    ['foe-far', stout(), 11, 5],
    ['foe-out', stout(), 12, 5],
    ['friend', stout(), 5, 7],
  ];

  function broken(staff: string, used: number, draw: () => number) {
    const at = holding(staff, edition, crowd);
    at.me.used[staff] = used;
    const beats = doByHand(at.battle, at.me, { key: `action/deed/${staff}:break` }, draw) ?? [];
    const lost = ['foe-near', 'foe-mid', 'foe-far', 'foe-out', 'friend', 'me'].map((id) => lostBy(at.one(id)));
    return { ...at, beats, lost };
  }

  it('bursts by the charges left in it, and harms whoever broke it the most of all', () => {
    const { me, beats, battle, lost } = broken(POWER, 10, rolls([2, 2], LOW, LOW, LOW, LOW));
    expect(lost).toEqual(isOlder ? [80, 60, 40, 0, 80, 160] : [40, 40, 40, 0, 40, 160]);
    expect(beats.flatMap((beat) => (beat.is === 'hurt' ? beat.parts.map(({ type }) => type) : []))).toEqual(
      Array.from({ length: 5 }, () => 'force')
    );
    expect(battle.gearCame).toEqual([{ who: 'me', id: POWER, as: 'gone' }]);
    expect([gripOf(battle, me), keysOf(battle, me, /staff-of/)]).toEqual([[], []]);
  });

  it('is harder on those about it for a staff of the magi, by the newer book, and saves halve it', () => {
    const { lost } = broken(MAGI, 40, rolls([2, 2], HIGH, HIGH, HIGH, HIGH));
    expect(lost).toEqual(isOlder ? [40, 30, 20, 0, 40, 160] : [30, 30, 30, 0, 30, 160]);
  });

  it('takes whoever broke it off to another plane out of it one time in two', () => {
    const { me, lost } = broken(POWER, 0, rolls([1, 2], LOW, LOW, LOW, LOW));
    expect([lost.at(-1), lost[0] > 0, me.gone !== undefined]).toEqual([0, true, true]);
  });

  it('is never done by one left to itself', () => {
    const { battle, me } = holding(POWER, edition, [['foe', stout(), 7, 5]]);
    me.used[POWER] = 20;
    const told: Beat[] = [];
    for (let step = 0; step < 6; step++) told.push(...(takeStep(battle, me, () => 0.5) ?? []));
    expect(told.some((beat) => beat.is === 'broken')).toBe(false);
    expect(told.length).toBeGreaterThan(0);
  });
});

describe('a staff of power', () => {
  it('adds force to a hit struck with it for a charge, by the older book alone', () => {
    const struck = (edition: RulesEdition) => {
      const at = holding(POWER, edition, [['foe', stout(), 6, 5]]);
      const order = { key: `action/blow/${blowOfStaff(POWER)}`, targets: ['foe'] };
      doByHand(at.battle, at.me, order, rolls([15, 20], [3, 6]));
      const [key] = keysOf(at.battle, at.me, /strike/);
      if (!key) return null;
      const beats = doByHand(at.battle, at.me, { key, targets: ['foe'] }, rolls([5, 6])) ?? [];
      return { dealt: dealtTo(beats, 'foe'), used: at.me.used[POWER] };
    };
    expect(struck('5.1')).toEqual({ dealt: { force: 5 }, used: 1 });
    expect(struck('5.2.1')).toBeNull();
  });

  it('casts what the book has it cast, each for its own charges', () => {
    const { battle, me } = holding(POWER, '5.2.1', [['foe', stout(), 8, 5]]);
    const [levitate] = keysOf(battle, me, /levitate/);
    doByHand(battle, me, { key: levitate, targets: ['me'] }, () => 0.5);
    expect(me.used[POWER]).toBe(2);
    me.spent.action = false;
    me.used[POWER] = 15;
    expect([keysOf(battle, me, /wall-of-force/).length > 0, keysOf(battle, me, /globe-of/)]).toEqual([true, []]);
  });
});

describe.each(EDITIONS)('a staff of the magi, by the %s rules', (edition) => {
  const isOlder = edition === '5.1';

  function casting(spells: Record<string, number>, order: { key: string; targets?: string[]; at?: number }, used = 30) {
    const at = holding(MAGI, edition, [
      ['foe', casterOf(spells, { hp: 200 }), 8, 5],
      ['friend', stout(), 5, 7],
    ]);
    at.me.used[MAGI] = used;
    at.battle.turn = 'foe';
    const beats = doByHand(at.battle, at.one('foe'), order, () => 0.05) ?? [];
    return { ...at, beats };
  }

  it('has whoever holds it save well against spells, and casts six for no charge', () => {
    const { battle, me } = holding(MAGI, edition, [['foe', stout(), 8, 5]]);
    const against = (spell: boolean) => saveOddsOf(battle, me, 'wis', { name: 'x', by: 'foe', spell }).mode;
    expect([against(true), against(false)]).toEqual(['advantage', 'plain']);
    me.used[MAGI] = 50;
    const left = new Set(keysOf(battle, me, new RegExp(`@${MAGI}`)).map((key) => key.split('/')[2]));
    expect([...left].sort()).toEqual([
      'arcane-lock',
      'detect-magic',
      'enlarge-reduce',
      'light',
      'protection-from-evil-and-good',
    ]);
    me.grip = [];
    expect(against(true)).toBe('plain');
  });

  it('takes in a spell aimed at its holder alone, for as many charges as the level of that', () => {
    const { me, beats, one } = casting({ harm: 6 }, { key: 'action/spell/harm/6', targets: ['me'] });
    expect(beats).toContainEqual({ is: 'absorbsSpell', who: 'me', name: `${MAGI}:absorbs`, spell: 'harm', level: 6 });
    expect([me.used[MAGI], me.reacted, lostBy(me)]).toEqual([24, true, 0]);
    expect(one('foe').used['slot:6']).toBe(1);
  });

  it('takes in none of an area, none cast at another, and none with no reaction left', () => {
    const isIn = (beats: readonly Beat[]): boolean => beats.some((beat) => beat.is === 'absorbsSpell');
    const area = casting({ fireball: 3 }, { key: 'action/spell/fireball/3', at: 5 * 20 + 5 });
    const other = casting({ harm: 6 }, { key: 'action/spell/harm/6', targets: ['friend'] });
    expect([isIn(area.beats), isIn(other.beats)]).toEqual([false, false]);
    const late = holding(MAGI, edition, [['foe', casterOf({ harm: 6 }), 8, 5]]);
    late.me.reacted = true;
    late.battle.turn = 'foe';
    const order = { key: 'action/spell/harm/6', targets: ['me'] };
    expect(isIn(doByHand(late.battle, late.one('foe'), order, () => 0.05) ?? [])).toBe(false);
  });

  it('lets by one that would be more than the staff holds, which bursts where it is taken in all the same', () => {
    const order = { key: 'action/spell/harm/6', targets: ['me'] };
    expect(casting({ harm: 6 }, order, 5).beats.some((beat) => beat.is === 'absorbsSpell')).toBe(false);
    const make = (used: number) => () => {
      const at = holding(MAGI, edition, [['foe', casterOf({ harm: 6 }, { hp: 900 }), 7, 5]]);
      at.me.used[MAGI] = used;
      at.battle.turn = 'foe';
      return at.battle;
    };
    const told = (used: number) =>
      askedThrough(
        make(used),
        (battle, draws) => doByHand(battle, fighterIn(battle, 'foe'), order, draws),
        rolls([2, 2], LOW, LOW),
        [`${MAGI}:absorbs`]
      ).done ?? [];
    const all = told(5);
    expect(all.filter((beat) => beat.is === 'broken')).toEqual([{ is: 'broken', who: 'me', name: MAGI, as: 'gone' }]);
    expect([dealtTo(all, 'me'), dealtTo(all, 'foe')]).toEqual([{ force: 720 }, { force: 45 * (isOlder ? 8 : 6) }]);
    expect(told(6).some((beat) => beat.is === 'broken')).toBe(false);
  });
});

describe.each(EDITIONS)('a staff of charming, by the %s rules', (edition) => {
  const HOLD = { key: 'action/spell/hold-person/2', targets: ['me'] };

  function charmed(draw: Parameters<typeof doByHand>[3], order = HOLD, used: Record<string, number> = {}) {
    const caster = casterOf({ 'hold-person': 2, harm: 6 }, { hp: 200, tags: ['human'] });
    const at = holding(CHARMING, edition, [['foe', caster, 8, 5]]);
    Object.assign(at.me.used, used);
    at.battle.turn = 'foe';
    const beats = doByHand(at.battle, at.one('foe'), order, draw) ?? [];
    return { ...at, foe: at.one('foe'), beats };
  }

  it('has its holder come through an enchantment aimed at them alone, once a day', () => {
    const { me, foe } = charmed(rolls(LOW, HIGH), HOLD, { [CHARMING]: 10 });
    expect([has(me, 'paralyzed'), has(foe, 'paralyzed'), me.used[`${CHARMING}:resists`]]).toEqual([false, false, 1]);
    expect(has(charmed(rolls(LOW), HOLD, { [CHARMING]: 10, [`${CHARMING}:resists`]: 1 }).me, 'paralyzed')).toBe(true);
    const harmed = charmed(() => 0.02, { key: 'action/spell/harm/6', targets: ['me'] });

    expect([harmed.me.hp < 900, harmed.me.used[`${CHARMING}:resists`] ?? 0]).toEqual([true, 0]);
  });

  it('turns it back on its caster for a charge, as though its holder had cast it', () => {
    const { battle, me, foe, beats } = charmed(rolls(HIGH, [9, 20]));
    expect(has(me, 'paralyzed')).toBe(false);
    const held = foe.effects.find((one) => one.condition === 'paralyzed');
    expect([held?.from, held?.name, me.holding, foe.holding]).toEqual(['me', 'hold-person', 'hold-person', undefined]);
    expect([me.used[CHARMING], me.reacted]).toEqual([1, true]);
    const [own] = battle.fighters.flatMap(({ creature }) =>
      (creature.actions ?? []).flatMap((one) => (one.kind === 'spells' && one.dc ? [one.dc] : []))
    );
    const asked = beats.flatMap((beat) => (beat.is === 'save' && beat.who === 'foe' ? [beat.dc] : []));
    expect(asked).toEqual([own]);
    expect(own).not.toBe(13);
  });

  it('does neither with the staff out of its holder’s hands, nor the second with no charge or no reaction left', () => {
    expect(charmed(rolls(HIGH), HOLD, { [CHARMING]: 10 }).foe.effects).toEqual([]);
    const { battle, me, one } = holding(CHARMING, edition, [['foe', casterOf({ 'hold-person': 2 }), 8, 5]]);
    me.grip = [];
    battle.turn = 'foe';
    doByHand(battle, one('foe'), HOLD, rolls(LOW));
    expect(has(me, 'paralyzed')).toBe(true);
  });
});

describe.each(EDITIONS)('a staff of swarming insects, by the %s rules', (edition) => {
  it('hides all about its holder in a cloud that goes with them and that they see through', () => {
    const at = holding(INSECTS, edition, [['foe', stout(), 8, 5]], { role: 'druid' });
    const { battle, me, one } = at;
    const [key] = keysOf(battle, me, /:cloud/);
    doByHand(battle, me, { key }, rolls());
    expect(me.used[INSECTS]).toBe(1);
    expect([canSee(battle, me, one('foe')), canSee(battle, one('foe'), me)]).toEqual([true, false]);
    me.at += 6 * 20;
    expect(canSee(battle, one('foe'), me)).toBe(false);
  });
});

describe.each(EDITIONS)('a staff of the woodlands, by the %s rules', (edition) => {
  const isOlder = edition === '5.1';
  const others: readonly Placed[] = [['foe', stout(), 12, 5]];

  it('casts one of its spells for no charge by the older book', () => {
    const { battle, me } = holding(WOODS, edition, others, { role: 'druid' });
    me.used[WOODS] = 10;
    const left = keysOf(battle, me, /\/0@staff/).map((key) => key.split('/')[2]);
    expect(left).toEqual(isOlder ? ['pass-without-trace'] : []);
  });

  it('grows into a tree in earth, which stands in the way till whoever planted it makes it a staff again', () => {
    const indoors = holding(WOODS, edition, others, { role: 'druid' });
    expect(keysOf(indoors.battle, indoors.me, /:tree/)).toEqual([]);
    const { battle, me, one } = holding(WOODS, edition, others, { role: 'druid', outdoors: true });
    const [key] = keysOf(battle, me, /:tree/);
    const spot = 5 * 20 + 6;
    doByHand(battle, me, { key, at: spot }, rolls());
    expect([me.used[WOODS], gripOf(battle, me), groundIs(battle.ground, spot, GROUND.solid)]).toEqual([1, [], true]);
    one('foe').at = spot + 1;
    me.spent.action = false;
    expect(keysOf(battle, one('foe'), /back|pull-out/)).toEqual([]);
    const [back] = keysOf(battle, me, /back|pull-out/);
    expect(back).toBe(`action/deed/${WOODS}:back`);
    doByHand(battle, me, { key: back }, rolls());
    expect([battle.standing, groundIs(battle.ground, spot, GROUND.solid)]).toEqual([[], false]);
  });
});

describe.each(EDITIONS)('a staff of thunder and lightning, by the %s rules', (edition) => {
  const isOlder = edition === '5.1';
  const others: readonly Placed[] = [
    ['foe', stout(), 6, 5],
    ['foe-far', stout(), 5, 14],
  ];
  const bolt = 5 * 20 + 6;

  const struck = () => {
    const at = holding(STORMS, edition, others, { role: 'fighter' });
    const order = { key: `action/blow/${blowOfStaff(STORMS)}`, targets: ['foe'] };
    doByHand(at.battle, at.me, order, rolls([15, 20], [3, 6]));
    return at;
  };

  it('adds lightning to a hit, or stuns whom it hits, each once a day', () => {
    const { battle, me, one } = struck();
    const follows = () => keysOf(battle, me, /spell\/staff-of-thunder/).map((key) => key.split(':')[1].split('/')[0]);
    expect(follows()).toEqual(isOlder ? ['lightning', 'thunder'] : ['lightning', 'thunder', 'both']);
    const [lightning, thunder] = keysOf(battle, me, /spell\/staff-of-thunder/);
    const beats = doByHand(battle, me, { key: lightning, targets: ['foe'] }, rolls([3, 6], [4, 6])) ?? [];
    expect(dealtTo(beats, 'foe')).toEqual({ lightning: 7 });
    doByHand(battle, me, { key: thunder, targets: ['foe'] }, rolls(LOW));
    expect(has(one('foe'), 'stunned')).toBe(true);
    expect([me.used[`${STORMS}:lightning`], me.used[`${STORMS}:thunder`], me.used[`${STORMS}:both`]]).toEqual([
      1,
      1,
      undefined,
    ]);
  });

  it('does both of those with a bonus action by the newer book, with neither of them spent', () => {
    const { battle, me, one } = struck();
    const [both] = keysOf(battle, me, /spell.*:both/);
    if (isOlder) return expect(both).toBeUndefined();
    const beats = doByHand(battle, me, { key: both, targets: ['foe'] }, rolls([3, 6], [4, 6], LOW)) ?? [];
    expect([dealtTo(beats, 'foe'), has(one('foe'), 'stunned'), me.spent.bonus]).toEqual([{ lightning: 7 }, true, true]);
    expect([me.used[`${STORMS}:lightning`], me.used[`${STORMS}:thunder`], me.used[`${STORMS}:both`]]).toEqual([
      undefined,
      undefined,
      1,
    ]);
  });

  it('sends out a bolt or a clap with an action, or both at once by the older book', () => {
    const at = holding(STORMS, edition, others, { role: 'fighter' });
    const { battle, me, one } = at;
    const lowly = (): number => 0.02;
    const clap = doByHand(battle, me, { key: `action/deed/${STORMS}:clap` }, lowly) ?? [];
    expect([dealtTo(clap, 'foe'), dealtTo(clap, 'foe-far')]).toEqual([{ thunder: 2 }, { thunder: 2 }]);
    expect([has(one('foe'), 'deafened'), lostBy(me)]).toEqual([true, 0]);
    expect(clap).toContainEqual({ is: 'booms', who: 'me', name: `${STORMS}:clap`, at: me.at, feet: 600 });
    me.spent.action = false;
    const strike = doByHand(battle, me, { key: `action/deed/${STORMS}:strike`, at: bolt }, lowly) ?? [];
    expect([dealtTo(strike, 'foe'), dealtTo(strike, 'foe-far')]).toEqual([{ lightning: 9 }, {}]);
    me.spent.action = false;
    expect(keysOf(battle, me, /:(?:strike|clap)$/)).toEqual([]);
    const both = keysOf(battle, me, /:both$/);
    expect(both).toEqual(isOlder ? [`action/deed/${STORMS}:both`] : []);
  });

  it('spends neither the bolt nor the clap on both at once, by the older book', () => {
    if (!isOlder) return;
    const { battle, me } = holding(STORMS, edition, others, { role: 'fighter' });
    const beats = doByHand(battle, me, { key: `action/deed/${STORMS}:both`, at: bolt }, () => 0.02) ?? [];
    for (let more = 0; more < 3 && (me.spent.pending?.length ?? 0) > 0; more++) {
      const [next] = keysOf(battle, me, /-both$/);
      beats.push(...(doByHand(battle, me, { key: next, at: bolt }, () => 0.02) ?? []));
    }
    expect(dealtTo(beats, 'foe')).toEqual({ lightning: 9, thunder: 2 });
    expect([me.used[`${STORMS}:strike`], me.used[`${STORMS}:clap`], me.used[`${STORMS}:both`]]).toEqual([
      undefined,
      undefined,
      1,
    ]);
  });
});
