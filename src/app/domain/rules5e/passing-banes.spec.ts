import { checkOddsOf, rollCheck } from '@axe/domain/rules5e/ability-checks';
import { type Battle, canReact } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { modeOfBlow, saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { castsOf } from '@axe/domain/rules5e/blows';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { comeBackNear } from '@axe/domain/rules5e/coming-back';
import { armourOf, attacksLeftOf, GONE, isHeldBack, speedOf } from '@axe/domain/rules5e/conditions';
import { hurt } from '@axe/domain/rules5e/harm';
import type { AttackAction, BoonGiven, HitEffect, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { doPlain, perform, usesOf } from '@axe/domain/rules5e/uses';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { does, HIT, type Met, met, ONE, TWENTY, under, useOf } from '@axe/testing/rules5e-met';

const CLUB = { kind: 'attack', name: 'Club', text: '', to: 'melee', bonus: 5, hit: {} } as AttackAction;

/** Has the monster do something legendary of its own to `a`. */
const legendary = (at: Met, name: string, ...dice: Parameters<typeof rolls>) => {
  const use = useOf(at, name, 'legendary');
  if (!use) throw new Error(`no ${name}`);
  return perform(at.battle, at.foe, use, { targets: ['a'], at: at.a.at }, rolls(...dice));
};
/** Has somebody take a turn in which nothing is done, all its rolls the middling ones. */
const passes = ({ battle }: Met, who: Met['a'], ...dice: Parameters<typeof rolls>): void => {
  beginTurn(battle, who, rolls());
  endTurn(battle, who, rolls(...dice));
};
const near = { far: false, long: false };
const CLUB_HARM = [{ dice: '1d4', type: 'bludgeoning' as const }];

describe('what slows one', () => {
  it.each(['copper-dragon-wyrmling', 'young-copper-dragon', 'adult-copper-dragon', 'ancient-copper-dragon'])(
    'is the slowing breath of the %s, till a save ends it, or a minute is up, by the older rules',
    (id) => {
      const at = met('5.1', id, { saves: [0, 0, 5, 0, 0, 0] });
      does(at, 'Slowing Breath', ONE, ONE);
      expect([speedOf(at.battle, at.a), canReact(at.a)]).toEqual([15, false]);
      beginTurn(at.battle, at.a, rolls());
      expect(attacksLeftOf(at.battle, at.a)).toBe(1);
      at.a.spent.action = true;
      expect([isHeldBack(at.a, 'bonus'), isHeldBack(at.a, 'move')]).toEqual([true, false]);
      endTurn(at.battle, at.a, rolls(ONE));
      expect(speedOf(at.battle, at.a)).toBe(15);
      passes(at, at.a, TWENTY);
      expect([speedOf(at.battle, at.a), canReact(at.a)]).toEqual([30, true]);
    }
  );

  it.each(['copper-dragon-wyrmling', 'young-copper-dragon', 'adult-copper-dragon', 'ancient-copper-dragon'])(
    'is the slowing breath of the %s, till the end of its next turn, by the newer rules',
    (id) => {
      const at = met('5.2.1', id);
      does(at, 'Slowing Breath', ONE, ONE);
      beginTurn(at.battle, at.a, rolls());
      expect([speedOf(at.battle, at.a), canReact(at.a), attacksLeftOf(at.battle, at.a)]).toEqual([15, false, Infinity]);
      endTurn(at.battle, at.a, rolls(ONE));
      expect(speedOf(at.battle, at.a)).toBe(30);
    }
  );

  it('is the slowing of a stone golem, of all its foes about it that it sees', () => {
    const golem = rulesShelf('5.1').monster('stone-golem');
    const battle = battleOf(
      [
        ['foe', golem, 8, 5],
        ['foe2', dummy(), 8, 7],
        ['a', dummy(), 7, 5],
        ['b', dummy(), 10, 5],
        ['unseen', dummy(), 8, 4],
        ['far', dummy(), 13, 5],
      ],
      { edition: '5.1' }
    );
    const at = { battle, foe: fighterIn(battle, 'foe'), a: fighterIn(battle, 'a'), friend: fighterIn(battle, 'b') };
    fighterIn(battle, 'unseen').effects.push({ name: 'x', from: 'unseen', condition: 'invisible' });
    does(at, 'Slow', ONE, ONE, ONE, ONE, ONE);
    const speeds = battle.fighters.map((one) => speedOf(battle, one));
    expect(speeds).toEqual([30, 30, 15, 15, 30, 30]);
  });

  it.each([
    ['adult-white-dragon', 'Freezing Burst', 0],
    ['adult-brass-dragon', 'Scorching Sands', 15],
  ])('is what the legendary %s does by its %s, till the end of its next turn', (id, name, feet) => {
    const at = met('5.2.1', id);
    legendary(at, name, ...Array.from({ length: 12 }, () => ONE));
    passes(at, at.foe);
    expect(speedOf(at.battle, at.a)).toBe(feet);
    passes(at, at.a);
    expect(speedOf(at.battle, at.a)).toBe(30);
  });

  it.each([
    ['frost-giant', 'Great Bow'],
    ['merfolk-skirmisher', 'Ocean Spear'],
  ])('is the hit of the %s with its %s, by ten feet till the end of its next turn', (id, name) => {
    const at = met('5.2.1', id);
    does(at, name, HIT, HIT, HIT);
    passes(at, at.foe);
    expect(speedOf(at.battle, at.a)).toBe(20);
    passes(at, at.a);
    expect(speedOf(at.battle, at.a)).toBe(30);
  });

  it('is the breath of a steam mephit, till the end of the next turn of the mephit', () => {
    const at = met('5.2.1', 'steam-mephit');
    beginTurn(at.battle, at.foe, rolls(ONE));
    does(at, 'Steam Breath', ONE, ONE, ONE);
    endTurn(at.battle, at.foe, rolls());
    passes(at, at.a);
    expect(speedOf(at.battle, at.a)).toBe(20);
    passes(at, at.foe);
    expect(speedOf(at.battle, at.a)).toBe(30);
  });
});

describe('what takes something of its next turn from one', () => {
  it('is an ice spear, which leaves it a move or an action, and no bonus action nor reaction', () => {
    const at = met('5.2.1', 'ice-devil');
    does(at, 'Ice Spear', HIT);
    beginTurn(at.battle, at.a, rolls());
    expect([speedOf(at.battle, at.a), canReact(at.a)]).toEqual([20, false]);
    const held = () => (['action', 'bonus', 'move'] as const).map((what) => isHeldBack(at.a, what));
    expect(held()).toEqual([false, true, false]);
    at.a.spent.feet = 5;
    expect(held()).toEqual([true, true, false]);
    at.a.spent = { ...at.a.spent, feet: 0, action: true };
    expect(held()).toEqual([false, true, true]);
    endTurn(at.battle, at.a, rolls());
    expect([held()[1], speedOf(at.battle, at.a), canReact(at.a)]).toEqual([false, 30, true]);
  });

  it('is the lightning blade of a balor, its reactions till the start of the next turn of the balor', () => {
    const at = met('5.2.1', 'balor');
    does(at, 'Lightning Blade', HIT);
    passes(at, at.a);
    expect(canReact(at.a)).toBe(false);
    beginTurn(at.battle, at.foe, rolls());
    expect(canReact(at.a)).toBe(true);
  });

  it('is the cloud of a dretch, either its action or its bonus action and its reactions for as long as it is poisoned', () => {
    const at = met('5.2.1', 'dretch');
    does(at, 'Fetid Cloud', ONE, ONE);
    beginTurn(at.battle, at.a, rolls());
    at.a.spent.action = true;
    expect([under(at.a), isHeldBack(at.a, 'bonus'), canReact(at.a)]).toEqual([['poisoned'], true, false]);
    endTurn(at.battle, at.a, rolls());
    expect([under(at.a), isHeldBack(at.a, 'bonus'), canReact(at.a)]).toEqual([[], false, true]);
  });
});

describe('what bears on the rolls of a turn', () => {
  it('gives the next attack at one a worg bit advantage, and no other', () => {
    const at = met('5.2.1', 'worg');
    const { battle, foe, a } = at;
    expect(modeOfBlow(battle, foe, a, near, { action: CLUB })).toBe('plain');
    does(at, 'Bite', HIT);
    expect(modeOfBlow(battle, foe, a, near, { action: CLUB })).toBe('advantage');
    does(at, 'Bite', ONE, ONE);
    expect(modeOfBlow(battle, foe, a, near, { action: CLUB })).toBe('plain');
  });

  it.each([
    ['ettin', 'Morningstar'],
    ['fire-giant', 'Hammer Throw'],
  ])('puts the next attack of one a %s hit with its %s at a disadvantage', (id, name) => {
    const at = met('5.2.1', id);
    does(at, name, HIT, HIT, HIT);
    at.a.at = at.battle.ground.grid.cols * 5 + 7;
    const { battle, foe, a, friend } = at;
    expect(modeOfBlow(battle, a, foe, near, { action: CLUB })).toBe('disadvantage');
    const [club] = a.creature.actions!;
    perform(battle, a, { as: 'action', action: club }, { targets: ['foe'], at: foe.at }, rolls(ONE, ONE));
    expect([a, friend].map((one) => modeOfBlow(battle, one, foe, near, { action: CLUB }))).toEqual(['plain', 'plain']);
  });

  it('gives the captain that hits with its rapier advantage on the next attack of the turn', () => {
    const at = met('5.2.1', 'pirate-captain');
    const { battle, foe, a } = at;
    const mode = () => modeOfBlow(battle, foe, a, near, { action: CLUB });
    does(at, 'Rapier', ONE);
    expect(mode()).toBe('plain');
    does(at, 'Rapier', HIT);
    expect(mode()).toBe('advantage');
    does(at, 'Rapier', ONE, ONE);
    expect(mode()).toBe('plain');
    does(at, 'Rapier', HIT);
    endTurn(battle, foe, rolls());
    expect(mode()).toBe('plain');
  });

  it('gives it to nobody till the end of a turn that is not its own', () => {
    const at = met('5.2.1', 'pirate-captain');
    does(at, 'Rapier', HIT);
    endTurn(at.battle, at.a, rolls());
    expect(modeOfBlow(at.battle, at.foe, at.a, near, { action: CLUB })).toBe('plain');
  });

  it('puts the attacks and checks of one deafened by ravens at a disadvantage', () => {
    const at = met('5.2.1', 'swarm-of-ravens');
    does(at, 'Cacophony', ONE);
    const { battle, foe, a } = at;
    const modes = () => [
      modeOfBlow(battle, a, foe, near, { action: CLUB }),
      checkOddsOf(battle, a, { ability: 'str' }).mode,
    ];
    expect([under(a), ...modes()]).toEqual([['deafened'], 'disadvantage', 'disadvantage']);
    beginTurn(battle, foe, rolls());
    expect([under(a), ...modes()]).toEqual([[], 'plain', 'plain']);
  });

  it('takes two off the armour class of one in a miasma', () => {
    const at = met('5.2.1', 'adult-green-dragon');
    legendary(at, 'Noxious Miasma', ONE, ONE, ONE, ONE);
    expect(armourOf(at.a)).toBe(10);
    passes(at, at.a);
    expect(armourOf(at.a)).toBe(12);
  });

  it('makes concentrating the harder, and no other save, in a cloud of insects', () => {
    const at = met('5.2.1', 'adult-black-dragon');
    legendary(at, 'Cloud of Insects', ONE, ONE, ONE, ONE, ONE);
    const { battle, a } = at;
    a.holding = 'bless';
    const beats = hurt(battle, a, [{ amount: 1, type: 'fire' }], { by: 'foe', name: 'x' }, rolls(TWENTY, ONE));
    expect(beats).toContainEqual(expect.objectContaining({ is: 'save', who: 'a', ability: 'con', made: false }));
    expect(a.holding).toBeUndefined();
    expect(saveOddsOf(battle, a, 'con', { name: 'x', by: 'foe' }).mode).toBe('plain');
  });

  it.each([
    ['adult-copper-dragon', 6],
    ['ancient-copper-dragon', 8],
  ])('takes a die off the attacks and checks, not the saves, of one the %s set laughing', (id, sides) => {
    const at = met('5.2.1', id);
    const { battle, foe, a } = at;
    legendary(at, 'Giggling Magic', ONE);
    const { mode, bonus } = checkOddsOf(battle, a, { ability: 'str' });
    const check = rollCheck(battle, a, { ability: 'str' }, rolls([10, 20], [4, sides]));
    expect([mode, check.total]).toEqual(['plain', 10 + bonus - 4]);
    const [club] = a.creature.actions as AttackAction[];
    const swing = () =>
      perform(battle, a, { as: 'action', action: club }, { targets: ['foe'], at: foe.at }, rolls([10, 20], [4, sides]));
    expect(swing()).toContainEqual(
      expect.objectContaining({ is: 'attack', roll: expect.objectContaining({ total: 10 + club.bonus - 4 }) })
    );
    expect(saveOddsOf(battle, a, 'dex', { name: 'x', by: 'foe' }).mode).toBe('plain');
    passes(at, a);
    expect(rollCheck(battle, a, { ability: 'str' }, rolls([10, 20], [4, sides])).total).toBe(10 + bonus);
  });
});

describe('one hit by a monster as its words have it', () => {
  it('is dealt the dice of a balor of the older rules three times over by a telling blow', () => {
    const at = met('5.1', 'balor');
    const dice = Array.from({ length: 18 }, () => [2, 8] as const);
    expect(dealtTo(does(at, 'Longsword', TWENTY, ...dice), 'a')).toEqual({ slashing: 26, lightning: 18 });
  });

  it.each<[RulesEdition, string[]]>([
    ['5.1', ['large', 'huge']],
    ['5.2.1', ['large']],
  ])('is stuck to a mimic, the harder to break loose of, %s', (edition, sizes) => {
    const stuck = (['large', 'huge', 'gargantuan'] as const).filter((size) => {
      const at = met(edition, 'mimic', { size });
      does(at, 'Pseudopod', HIT);
      return at.a.effects.some(({ condition, sticks }) => condition === 'grappled' && sticks);
    });
    expect(stuck).toEqual(sizes);
    const at = met(edition, 'mimic');
    does(at, 'Pseudopod', HIT);
    const beats = doPlain(at.battle, at.a, 'escape', 'action', rolls(TWENTY, ONE));
    expect(beats).toContainEqual(expect.objectContaining({ is: 'save', who: 'a', check: true, made: false }));
  });

  it('casts nothing that takes words in the vortex of a stalker, but what it does without them', () => {
    const known = { 'hold-person': 2, 'hypnotic-pattern': 3, 'ice-knife': 1, 'magic-missile': 1 };
    const at = met('5.2.1', 'invisible-stalker', casterOf(known));
    const cast = () => [...new Set(castsOf(at.battle, at.a, 'action').map(({ cast: one }) => one!.spell.id))].sort();
    expect(cast()).toEqual(Object.keys(known));
    does(at, 'Vortex', ONE, ONE);
    expect(under(at.a)).toEqual(['grappled']);
    expect(cast()).toEqual(['hypnotic-pattern', 'ice-knife']);
    const [spells] = at.a.creature.actions!.filter(({ kind }) => kind === 'spells');
    Object.assign(spells, { without: ['verbal', 'somatic'] });
    expect(cast()).toHaveLength(4);
    at.a.effects = [];
    Object.assign(spells, { without: undefined });
    expect(cast()).toHaveLength(4);
  });
});

describe('what laying such a thing is worth', () => {
  /** What a blow that lays something, or gives its striker something, is worth over one that does not. */
  const worthOf = (hit: HitEffect, over: { holding?: string; own?: BoonGiven } = {}) => {
    const worth = (more: HitEffect) => {
      const battle = battleOf([
        ['me', dummy({ actions: [{ ...CLUB, bonus: 100, hit: { damage: CLUB_HARM, ...more } }] }), 5, 5],
        ['foe', dummy({ hp: 100 }), 6, 5],
      ]);
      const [me, foe] = ['me', 'foe'].map((id) => fighterIn(battle, id));
      foe.holding = over.holding;
      if (over.own) me.effects.push({ name: 'x', from: 'me', boon: over.own });
      const [use] = usesOf(battle, me, 'action');
      return bestAim(battle, me, use, temperOf(me)).worth;
    };
    return worth(hit) - worth({});
  };

  it('is more for keeping one from going anywhere than for slowing it', () => {
    const [held, slowed] = [0, 0.5].map((speedTimes) => worthOf({ gives: { speedTimes, until: 'targetEnd' } }));
    expect(held).toBeGreaterThan(slowed);
    expect(slowed).toBeGreaterThan(0);
  });

  it('is nothing for the concentration of one that holds nothing', () => {
    const gives: BoonGiven = { holdsBadly: true, until: 'targetEnd' };
    expect(worthOf({ gives })).toBeCloseTo(0);
    expect(worthOf({ gives }, { holding: 'bless' })).toBeGreaterThan(1);
  });

  it('is something for what it gives the striker, till it has it', () => {
    const self: BoonGiven = { attacksWell: true, once: true, until: 'turnEnd' };
    expect(worthOf({ self })).toBeGreaterThan(0);
    expect(worthOf({ self }, { own: self })).toBeCloseTo(0);
  });
});

describe('one a gold dragon banished', () => {
  it.each(['adult-gold-dragon', 'ancient-gold-dragon'])('is back where the %s has it on its next turn', (id) => {
    const at = met('5.2.1', id);
    const { battle, foe, a, friend } = at;
    legendary(at, 'Banish', ONE);
    expect([a.gone, under(a)]).toEqual([true, ['incapacitated']]);
    passes(at, a);
    expect(a.gone).toBe(true);
    const beats = beginTurn(battle, foe, rolls());
    expect(beats.filter((beat) => 'who' in beat && beat.who === 'a' && beat.is !== 'condition')).toEqual([
      { is: 'back', who: 'a' },
      { is: 'walk', who: 'a', way: [5 * 20 + 7, a.at], feet: 0, how: 'out' },
    ]);
    const { grid } = battle.ground;
    expect([a.gone, under(a), feetBetween(grid, foe, a) <= 120]).toEqual([undefined, [], true]);
    expect(feetBetween(grid, friend, a)).toBeGreaterThanOrEqual(60);
  });

  it('comes back where whoever plays the dragon says, where there is room for it and nobody stands', () => {
    const cell = (col: number, row: number): number => row * 20 + col;
    const make = () => {
      const dragon = { ...rulesShelf('5.2.1').monster('adult-gold-dragon') };
      const battle = battleOf([
        ['me', dragon, 8, 5],
        ['foe', dummy({ hp: 500 }), 7, 5],
        ['foe2', dummy({ hp: 500 }), 2, 2],
      ]);
      const me = fighterIn(battle, 'me');
      const banish = usesOf(battle, me, 'legendary').find(({ action }) => action.name === 'Banish')!;
      perform(battle, me, banish, { targets: ['foe'] }, rolls(ONE));
      return battle;
    };
    const back = (battle: Battle) => beginTurn(battle, fighterIn(battle, 'me'), rolls());
    const { battle, asked } = askedThrough(make, back, rolls(), [`${cell(15, 15)}`]);
    expect(asked[0].about).toEqual({ is: 'comesBack', who: 'me', at: 'foe', name: 'Banish' });
    const cells = asked[0].options.map((one) => one.cell);
    expect([cells.includes(cell(2, 2)), cells.includes(cell(9, 6)), cells.includes(cell(7, 5))]).toEqual([
      false,
      false,
      true,
    ]);
    expect([fighterIn(battle, 'foe').at, fighterIn(battle, 'foe').gone]).toEqual([cell(15, 15), undefined]);
  });

  it('comes back no farther from the dragon than so many feet', () => {
    const make = () => {
      const dragon = rulesShelf('5.2.1').monster('adult-gold-dragon');
      const battle = battleOf([
        ['me', dragon, 8, 5],
        ['foe', dummy({ hp: 500 }), 7, 5],
      ]);
      const [me, foe] = ['me', 'foe'].map((id) => fighterIn(battle, id));
      const banish = usesOf(battle, me, 'legendary').find(({ action }) => action.name === 'Banish')!;
      perform(battle, me, banish, { targets: ['foe'] }, rolls(ONE));
      foe.effects = foe.effects.map((one) => (one.back ? { ...one, back: { ...one.back, within: 15 } } : one));
      return battle;
    };
    const { battle, asked } = askedThrough(make, (one) => beginTurn(one, fighterIn(one, 'me'), rolls()), rolls(), []);
    const { grid } = battle.ground;
    const feet = asked[0].options.map(({ cell }) => feetBetween(grid, fighterIn(battle, 'me'), { at: cell!, span: 1 }));
    expect(Math.max(...feet)).toBe(15);
  });

  it('comes back as far from its friends as there is where the dragon is left to itself', () => {
    const at = met('5.2.1', 'adult-gold-dragon');
    legendary(at, 'Banish', ONE);
    at.friend.at = 18 * 20;
    beginTurn(at.battle, at.foe, rolls());
    expect([at.a.gone, at.a.at]).toEqual([undefined, 19 * 20 + 19]);
  });

  it('stays away as the turn comes for as long as something else keeps it away', () => {
    const at = met('5.2.1', 'adult-gold-dragon');
    legendary(at, 'Banish', ONE);
    at.a.effects.push({ name: GONE, from: 'x' });
    beginTurn(at.battle, at.foe, rolls());
    expect([at.a.gone, under(at.a)]).toEqual([true, []]);
  });

  it('comes back beside the space it left once the dragon is dead, where somebody has come to stand in that', () => {
    const at = met('5.2.1', 'adult-gold-dragon');
    const { battle, foe, a, friend } = at;
    legendary(at, 'Banish', ONE);
    const left = a.at;
    friend.at = left;
    foe.dead = true;
    const [banished] = a.effects.filter(({ back }) => back);
    a.effects = [];
    const beats = comeBackNear(battle, a, banished);
    expect(beats).toContainEqual({ is: 'walk', who: 'a', way: [left, a.at], feet: 0, how: 'out' });
    expect(feetBetween(battle.ground.grid, { at: left, span: 1 }, a)).toBe(5);
  });
});
