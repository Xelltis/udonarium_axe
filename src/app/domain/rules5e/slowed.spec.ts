import { keptOf } from '@axe/domain/adventure/run-board';
import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import type { Battle, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { canReact, freshTurn } from '@axe/domain/rules5e/battle';
import { cellsOfArea } from '@axe/domain/rules5e/battle-ground';
import { modeOfBlow } from '@axe/domain/rules5e/battle-rolls';
import { areaOfSpell, attackOfSpell, slowingOf, type SpellCast, strike, type Use } from '@axe/domain/rules5e/blows';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { attacksLeftOf, saveBonusOf } from '@axe/domain/rules5e/conditions';
import { doByHand } from '@axe/domain/rules5e/hand';
import { clearAfterFight } from '@axe/domain/rules5e/resting';
import type {
  ArmourName,
  AttackAction,
  BoonGiven,
  Creature,
  CreatureAction,
  RulesEdition,
  SpellPart,
  SpellsAction,
} from '@axe/domain/rules5e/rules-data';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { watchersOf } from '@axe/domain/rules5e/walking';
import { isWornOf } from '@axe/domain/rules5e/wearing';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

/** What slow lays on one who fails its save, as a book has it. */
function slowOf(edition: RulesEdition): BoonGiven {
  return rulesShelf(edition).spellOf('slow')!.fail!.gives!;
}

/** Lays slow on a fighter as a book has it. */
function slow(fighter: Fighter, edition: RulesEdition): void {
  fighter.effects.push({ name: 'Slow', from: 'x', boon: slowOf(edition) });
}

/** One who casts the spells given, with slots of every level. */
function caster(edition: RulesEdition, ...ids: string[]): Creature {
  const spells: SpellsAction = {
    kind: 'spells',
    name: 'Spellcasting',
    text: '',
    ability: 'cha',
    dc: 13,
    bonus: 5,
    spells: ids.map((spell) => ({ spell, slot: rulesShelf(edition).spellOf(spell)!.level })),
    slots: Object.fromEntries(Array.from({ length: 9 }, (_, at) => [at + 1, 4])),
  };
  return dummy({ scores: [10, 10, 10, 10, 10, 16], actions: [...dummy().actions!, spells] });
}

/** A fight of one against a foe beside it, the one first to go. */
function fight(edition: RulesEdition, me: Creature, foe: Partial<Creature> = {}) {
  const battle = battleOf(
    [
      ['me', me, 5, 5],
      ['foe', dummy({ hp: 200, ...foe }), 6, 5],
    ],
    { edition }
  );
  return { battle, me: fighterIn(battle, 'me'), foe: fighterIn(battle, 'foe') };
}

/** The use of an action of a fighter's by the kind of it, or of the spell it casts. */
function useOf(battle: Battle, fighter: Fighter, wanted: (use: Use) => boolean): Use {
  return usesOf(battle, fighter, 'action').find(wanted)!;
}

/** Those who would strike at a fighter for leaving their reach. */
const watching = (battle: Battle, fighter: Fighter): string[] => watchersOf(battle, fighter).map(({ foe }) => foe.id);

/** One that strikes twice with its club, as a monster's Multiattack. */
const CLUBBING: Partial<Creature> = {
  actions: [...dummy().actions!, { kind: 'multi', name: 'Multiattack', text: '', steps: [{ times: 2, of: ['Club'] }] }],
};

/** One whose Multiattack is a club and then another, or a club and then a breath. */
const BREATHING: Partial<Creature> = {
  actions: [
    ...dummy().actions!,
    {
      kind: 'save',
      name: 'Breath',
      text: '',
      save: 'dex',
      dc: 13,
      range: 30,
      fail: { damage: [{ dice: '2d6', type: 'fire' }] },
    },
    {
      kind: 'multi',
      name: 'Twice',
      text: '',
      steps: [
        { times: 1, of: ['Club'] },
        { times: 1, of: ['Club'] },
      ],
    },
    {
      kind: 'multi',
      name: 'Club and breath',
      text: '',
      steps: [
        { times: 1, of: ['Club'] },
        { times: 1, of: ['Breath'] },
      ],
    },
  ],
};

/** The club a fighter strikes with. */
const clubOf = (fighter: Fighter): AttackAction =>
  fighter.creature.actions!.find(({ name }) => name === 'Club') as AttackAction;

describe('being slowed', () => {
  it.each([
    ['5.1', 'turn', 'delayed'],
    ['5.2.1', 'attackAction', 'somatic'],
  ] as const)('is laid by slow as the book of %s has it', (edition, oneAttack, castsSlowly) => {
    expect(slowOf(edition)).toEqual({
      ac: -2,
      speedTimes: 0.5,
      saves: { dex: -2 },
      noReactions: true,
      oneOf: 'actionOrBonus',
      oneAttack,
      castsSlowly,
      saveEnds: true,
    });
  });

  it('takes two from the dexterity saves of whom it slows, and from no other', () => {
    const { foe } = fight('5.1', dummy());
    slow(foe, '5.1');
    expect([saveBonusOf(foe, 'dex'), saveBonusOf(foe, 'wis')]).toEqual([-2, 0]);
  });

  it.each([
    ['slowed', { name: 'Slow', from: 'x', boon: { noReactions: true } }],
    ['addled', { name: 'Confusion', from: 'x', boon: { addled: true } }],
    ['turned', { name: 'Turn Undead', from: 'x', condition: 'frightened', flees: 'turned' }],
  ] as const)('keeps one %s from reactions only while it lasts', (_, effect) => {
    const { battle, me, foe } = fight('5.1', dummy());
    foe.effects.push({ ...effect });
    expect([canReact(foe), watching(battle, me)]).toEqual([false, []]);
    foe.effects = [];
    expect([canReact(foe), watching(battle, me), foe.reacted]).toEqual([true, ['foe'], undefined]);
  });

  it('lets one take no reaction that has taken one, or cannot act', () => {
    const { foe } = fight('5.1', dummy());
    foe.reacted = true;
    expect(canReact(foe)).toBe(false);
    foe.reacted = undefined;
    foe.effects.push({ name: 'Stun', from: 'x', condition: 'stunned' });
    expect(canReact(foe)).toBe(false);
  });

  it('lets one slowed take its action or its bonus action, not both', () => {
    const dagger: CreatureAction = { ...dummy().actions![0], name: 'Dagger' };
    const { battle, foe } = fight('5.1', dummy(), { bonus: [dagger] });
    battle.turn = 'foe';
    foe.spent.action = true;
    expect(usesOf(battle, foe, 'bonus')).toHaveLength(1);
    slow(foe, '5.1');
    expect(usesOf(battle, foe, 'bonus')).toEqual([]);
  });

  it('lets one slowed make one attack alone in its turn by the older rules, of all Extra Attack gives', () => {
    const { battle, me } = fight('5.1', adventurerOf('fighter', 5, '5.1'));
    slow(me, '5.1');
    perform(
      battle,
      me,
      useOf(battle, me, ({ action }) => action.kind === 'multi'),
      {},
      rolls()
    );
    expect(attacksLeftOf(battle, me)).toBe(1);
    perform(battle, me, usesOf(battle, me, 'action')[0], { targets: ['foe'] }, rolls());
    expect([attacksLeftOf(battle, me), usesOf(battle, me, 'action'), me.spent.pending]).toEqual([
      0,
      [],
      [expect.objectContaining({ times: 1 })],
    ]);
    battle.turn = 'foe';
    expect(attacksLeftOf(battle, me)).toBe(Infinity);
  });

  it('lets one slowed strike with one ray alone of those a spell shoots, by the older rules', () => {
    const { battle, me } = fight('5.1', caster('5.1', 'scorching-ray'));
    slow(me, '5.1');
    const beats =
      doByHand(battle, me, { key: 'action/spell/scorching-ray/2', targets: ['foe'] }, rolls([10, 20])) ?? [];
    expect(beats.filter((beat) => beat.is === 'attack')).toHaveLength(1);
    expect(usesOf(battle, me, 'bonus').filter(({ action }) => action.kind === 'attack')).toEqual([]);
  });

  it('keeps one that may attack once in its turn from a spell that attacks, once it has attacked, but not from another', () => {
    const { battle, me } = fight('5.1', caster('5.1', 'fire-bolt', 'magic-missile'));
    me.effects.push({ name: 'x', from: 'x', boon: { oneAttack: 'turn' } });
    const spells = (): string[] => usesOf(battle, me, 'action').flatMap(({ cast }) => (cast ? [cast.spell.id] : []));
    expect(spells()).toEqual(expect.arrayContaining(['fire-bolt', 'magic-missile']));
    me.spent.attacks = 1;
    expect(spells()).not.toContain('fire-bolt');
    expect(spells()).toContain('magic-missile');
  });

  it('keeps one slowed from halving a hit by uncanny dodge', () => {
    const taken = (slowed: boolean): number => {
      const { battle, me, foe } = fight('5.1', dummy(), {
        traits: [{ name: 'Uncanny Dodge', text: '', does: 'uncannyDodge' }],
      });
      if (slowed) slow(foe, '5.1');
      strike(battle, me, clubOf(me), foe, rolls([15, 20], [4, 6]));
      return 200 - foe.hp;
    };
    expect([taken(false), taken(true)]).toEqual([3, 6]);
  });

  it('keeps one slowed from the attacks of Extra Attack by the newer rules, but not from one, nor from Multiattack', () => {
    const { battle, me, foe } = fight('5.2.1', adventurerOf('fighter', 5, '5.2.1'), CLUBBING);
    slow(me, '5.2.1');
    slow(foe, '5.2.1');
    const kinds = usesOf(battle, me, 'action').map(({ action }) => action.kind);
    expect([kinds.includes('multi'), kinds.includes('attack')]).toEqual([false, true]);
    battle.turn = 'foe';
    expect(usesOf(battle, foe, 'action').map(({ action }) => action.name)).toEqual(
      expect.arrayContaining(['Club', 'Multiattack'])
    );
  });

  it('lets one slowed by the newer rules strike as often as its Multiattack has it', () => {
    const { battle, foe } = fight('5.2.1', dummy(), CLUBBING);
    battle.turn = 'foe';
    slow(foe, '5.2.1');
    perform(
      battle,
      foe,
      useOf(battle, foe, ({ action }) => action.kind === 'multi'),
      {},
      rolls()
    );
    perform(battle, foe, usesOf(battle, foe, 'action')[0], { targets: ['me'] }, rolls());
    expect(usesOf(battle, foe, 'action').map(({ action }) => action.name)).toEqual(['Club']);
  });

  it('has one slowed by the older rules weigh a spell of rays as one ray alone, put off half the time', () => {
    const { battle, me } = fight('5.1', caster('5.1', 'scorching-ray'));
    const use = useOf(battle, me, ({ cast }) => cast !== undefined);
    const worth = (): number => bestAim(battle, me, use, temperOf(me)).worth;
    const free = worth();
    slow(me, '5.1');
    const one = worth();
    me.spent.attacks = 1;
    const thrift = -worth();
    expect(thrift).toBeGreaterThan(0);
    expect(one + thrift).toBeCloseTo((free + thrift) / 3 / 2);
  });

  it('has one slowed by the older rules weigh a Multiattack as one attack alone', () => {
    const { battle, foe } = fight('5.1', dummy(), CLUBBING);
    battle.turn = 'foe';
    const use = useOf(battle, foe, ({ action }) => action.kind === 'multi');
    const free = bestAim(battle, foe, use, temperOf(foe)).worth;
    slow(foe, '5.1');
    expect(bestAim(battle, foe, use, temperOf(foe)).worth).toBeCloseTo(free / 2);
  });

  it.each([
    ['Twice', 1],
    ['Club and breath', 0],
  ])('has one slowed by the older rules weigh the steps of %s that attack as one attack in all', (name, lost) => {
    const { battle, foe } = fight('5.1', dummy(), BREATHING);
    battle.turn = 'foe';
    const worthOf = (use: Use): number => bestAim(battle, foe, use, temperOf(foe)).worth;
    const use = useOf(battle, foe, ({ action }) => action.name === name);
    const club = worthOf(useOf(battle, foe, ({ action }) => action.name === 'Club'));
    const free = worthOf(use);
    slow(foe, '5.1');
    expect(worthOf(use)).toBeCloseTo(free - club * lost);
  });

  it('is worth more to lay for doing only one of a few things than for its armour class alone', () => {
    const worthOf = (gives: BoonGiven) => {
      const { battle, me } = fight('5.1', caster('5.1', 'slow'));
      const use = useOf(battle, me, ({ cast }) => cast !== undefined);
      const spell = { ...use.cast!.spell, fail: { gives } };
      return bestAim(battle, me, { ...use, cast: { ...use.cast!, spell } }, temperOf(me)).worth;
    };
    expect(worthOf(slowOf('5.1'))).toBeGreaterThan(worthOf({ ac: -2, speedTimes: 0.5, saveEnds: true }));
  });
});

describe("slowing those of the caster's choice", () => {
  /** A caster and seven foes packed together far from it, the first of them all but spent. */
  function crowd(edition: RulesEdition) {
    const foes = Array.from(
      { length: 7 },
      (_, at) => [`foe${at + 1}`, dummy({ hp: at === 0 ? 1 : 50 }), 9 + (at % 4), 10 + Math.floor(at / 4)] as const
    );
    const battle = battleOf([['me', caster(edition, 'slow'), 2, 2], ...foes], { edition });
    return { battle, me: fighterIn(battle, 'me') };
  }
  const slowed = (battle: Battle): string[] =>
    battle.fighters.filter((one) => one.effects.some(({ name }) => name === 'slow')).map(({ id }) => id);

  it.each(['5.1', '5.2.1'] as const)('slows six at most of those its cube catches, by the rules of %s', (edition) => {
    const { battle, me } = crowd(edition);
    doByHand(battle, me, { key: 'action/spell/slow/3', at: 10 * 20 + 10 }, rolls());
    expect(slowed(battle)).toHaveLength(6);
  });

  it('slows only those its caster names, of those its cube catches', () => {
    const { battle, me } = crowd('5.1');
    doByHand(battle, me, { key: 'action/spell/slow/3', at: 10 * 20 + 10, targets: ['foe2', 'foe7', 'me'] }, rolls());
    expect(slowed(battle)).toEqual(['foe2', 'foe7']);
  });

  it('has a caster aim at the six of the seven its cube would catch it would most like slowed', () => {
    const { battle, me } = crowd('5.1');
    const use = useOf(battle, me, ({ cast }) => cast !== undefined);
    const { targets } = bestAim(battle, me, use, temperOf(me)).aim;
    expect([targets?.length, targets?.includes('foe1')]).toEqual([6, false]);
  });
});

describe('casting slowed', () => {
  /** Casts a spell by hand at a level and at those named, with the dice given and middling ones after them. */
  function castBy(
    battle: Battle,
    who: Fighter,
    spell: string,
    level: number,
    targets: string[],
    ...faces: [number, number][]
  ) {
    const { cast: as } = rulesShelf(battle.edition).spellOf(spell)!;
    return doByHand(battle, who, { key: `${as}/spell/${spell}/${level}`, targets }, rolls(...faces)) ?? [];
  }

  it.each(['5.1', '5.2.1'] as const)('tells the spells that take gestures to cast, by the rules of %s', (edition) => {
    const { spellOf } = rulesShelf(edition);
    expect(['fireball', 'magic-missile', 'command', 'misty-step'].map((id) => spellOf(id)!.somatic === true)).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });

  it('puts off a spell of one action to the next turn on a d20 of 11 or more, by the older rules', () => {
    const { battle, me, foe } = fight('5.1', caster('5.1', 'magic-missile'));
    slow(me, '5.1');
    expect(castBy(battle, me, 'magic-missile', 1, ['foe'], [11, 20])).toEqual([
      { is: 'slowCast', who: 'me', spell: 'magic-missile', face: 11, sides: 20, comes: 'later' },
    ]);
    expect([foe.hp, me.used['slot:1'], me.begun?.aim]).toEqual([200, 1, { targets: ['foe'] }]);
    const next = beginTurn(battle, me, rolls());
    expect(next).toContainEqual({ is: 'finish', who: 'me', spell: 'magic-missile' });
    expect([foe.hp < 200, me.spent.action, me.begun, next.some((beat) => beat.is === 'slowCast')]).toEqual([
      true,
      true,
      undefined,
      false,
    ]);
  });

  it('casts a spell of one action at once on a d20 of 10 or less, and rolls for no spell of a bonus action', () => {
    const { battle, me, foe } = fight('5.1', caster('5.1', 'magic-missile', 'healing-word'));
    slow(me, '5.1');
    const now = castBy(battle, me, 'magic-missile', 1, ['foe'], [10, 20]);
    expect(now[0]).toEqual({ is: 'slowCast', who: 'me', spell: 'magic-missile', face: 10, sides: 20, comes: 'now' });
    expect([foe.hp < 200, me.begun]).toEqual([true, undefined]);
    me.spent = freshTurn();
    const bonus = castBy(battle, me, 'healing-word', 1, ['me'], [11, 20]);
    expect(bonus.some((beat) => beat.is === 'slowCast')).toBe(false);
  });

  it.each([
    ['is stunned', { name: 'Stun', from: 'x', condition: 'stunned' }],
    ['flees, turned', { name: 'Turn Undead', from: 'foe', condition: 'frightened', flees: 'turned' }],
    ['may only move', { name: 'Stench', from: 'x', boon: { oneOf: 'moveOnly' } }],
  ] as const)('wastes the spell begun where its caster %s as its next turn begins', (_, effect) => {
    const { battle, me, foe } = fight('5.1', caster('5.1', 'magic-missile'));
    slow(me, '5.1');
    castBy(battle, me, 'magic-missile', 1, ['foe'], [11, 20]);
    me.effects.push({ ...effect });
    expect(beginTurn(battle, me, rolls())).toContainEqual({
      is: 'finish',
      who: 'me',
      spell: 'magic-missile',
      wasted: true,
    });
    expect([foe.hp, me.begun]).toEqual([200, undefined]);
  });

  it.each([
    ['5.1', 'delayed', [undefined, undefined, undefined, undefined, 'delayed']],
    ['5.2.1', 'somatic', [undefined, undefined, undefined, 'somatic', undefined]],
  ] as const)('slows by the rules of %s no spell but one cast anew as it asks', (edition, how, otherwise) => {
    const { battle, me } = fight(edition, caster(edition, 'magic-missile'));
    slow(me, edition);
    const missile = rulesShelf(edition).spellOf('magic-missile')!;
    const use = useOf(battle, me, ({ cast }) => cast !== undefined);
    expect([
      slowingOf(me, missile, use),
      slowingOf(me, { ...missile, notSpell: true }, use),
      slowingOf(me, missile, { ...use, begun: true }),
      slowingOf(me, missile, { ...use, standing: {} as StandingSpell }),
      slowingOf(me, { ...missile, cast: 'bonus' }, use),
      slowingOf(me, { ...missile, somatic: undefined }, use),
    ]).toEqual([how, ...otherwise]);
    const bare = (...without: SpellPart[]) =>
      slowingOf(me, missile, { ...use, action: { ...use.action, without } as SpellsAction });
    expect([bare('somatic'), bare('verbal')]).toEqual([otherwise[4], how]);
  });

  it('has a spell finished as the next turn begins do all a spell does as it is cast, one it pushes asked by what lies there', () => {
    const { battle, me, foe } = fight('5.1', caster('5.1', 'thunderwave', 'moonbeam'));
    const moonbeam = battle.spellOf('moonbeam')!;
    const centre = 5 * 20 + 8;
    const cells = cellsOfArea(battle.ground, areaOfSpell(moonbeam)!, me, centre);
    battle.standing.push({
      spell: 'moonbeam',
      from: 'me',
      cells,
      centre,
      level: 2,
      dc: 13,
      bonus: 5,
      plus: 0,
      turns: 10,
      held: true,
    });
    me.holding = 'moonbeam';
    slow(me, '5.1');
    doByHand(battle, me, { key: 'action/spell/thunderwave/1', at: 5 * 20 + 7 }, rolls([11, 20]));
    const next = beginTurn(battle, me, rolls());
    expect([foe.at, next.filter((beat) => beat.is === 'save' && beat.who === 'foe')]).toEqual([
      centre,
      [expect.objectContaining({ ability: 'con' }), expect.objectContaining({ ability: 'con' })],
    ]);
  });

  it('fails a spell with gestures one time in four by the newer rules, its slot spent all the same', () => {
    const { battle, me, foe } = fight('5.2.1', caster('5.2.1', 'magic-missile', 'command'));
    slow(me, '5.2.1');
    expect(castBy(battle, me, 'magic-missile', 1, ['foe'], [25, 100])).toEqual([
      { is: 'slowCast', who: 'me', spell: 'magic-missile', face: 25, sides: 100, comes: 'never' },
    ]);
    expect([foe.hp, me.used['slot:1'], me.begun]).toEqual([200, 1, undefined]);
    me.spent = freshTurn();
    castBy(battle, me, 'magic-missile', 1, ['foe'], [26, 100]);
    expect(foe.hp).toBeLessThan(200);
    me.spent = freshTurn();
    const spoken = castBy(battle, me, 'command', 1, ['foe'], [1, 100]);
    expect(spoken.some((beat) => beat.is === 'slowCast')).toBe(false);
  });

  it('keeps a spell begun with what else is kept of a fighter, and lets it go as the fight ends', () => {
    const { battle, me } = fight('5.1', caster('5.1', 'magic-missile'));
    slow(me, '5.1');
    castBy(battle, me, 'magic-missile', 1, ['foe'], [11, 20]);
    expect(keptOf(me).begun?.aim).toEqual({ targets: ['foe'] });
    clearAfterFight([me]);
    expect(me.begun).toBeUndefined();
  });

  it.each([
    ['5.1', 0.5],
    ['5.2.1', 0.75],
  ] as const)('weighs a spell its caster may not cast at once at less, by the rules of %s', (edition, share) => {
    const battle = battleOf(
      [
        ['foe', caster(edition, 'magic-missile'), 5, 5],
        ['me', dummy({ hp: 200 }), 6, 5],
      ],
      { edition }
    );
    const foe = fighterIn(battle, 'foe');
    const use = useOf(battle, foe, ({ cast }) => cast !== undefined);
    const free = bestAim(battle, foe, use, temperOf(foe)).worth;
    slow(foe, edition);
    expect(bestAim(battle, foe, use, temperOf(foe)).worth).toBeCloseTo(free * share);
  });
});

describe('shocking grasp', () => {
  /** A cast of shocking grasp by one, as a hand would make it. */
  function castOf(edition: RulesEdition): SpellCast {
    const spell = rulesShelf(edition).spellOf('shocking-grasp')!;
    return { spell, known: { spell: spell.id }, level: 0, dc: 13, bonus: 5, plus: 3 };
  }

  it('strikes at an advantage one in armour of metal, by the older rules alone', () => {
    const modeAt = (edition: RulesEdition, wears?: ArmourName) => {
      const { battle, me, foe } = fight(edition, caster(edition, 'shocking-grasp'), { wears });
      return modeOfBlow(battle, me, foe, { far: false, long: false }, { action: attackOfSpell(me, castOf(edition)) });
    };
    expect([modeAt('5.1', 'plate'), modeAt('5.1', 'leather'), modeAt('5.1'), modeAt('5.2.1', 'plate')]).toEqual([
      'advantage',
      ...['plain', 'plain', 'plain'],
    ]);
  });

  it('keeps one it hits from reactions until its next turn begins, by the older rules', () => {
    const { battle, me, foe } = fight('5.1', caster('5.1', 'shocking-grasp'));
    doByHand(battle, me, { key: 'action/spell/shocking-grasp/0', targets: ['foe'] }, rolls([15, 20]));
    expect([canReact(foe), watching(battle, me)]).toEqual([false, []]);
    beginTurn(battle, foe, rolls());
    expect(canReact(foe)).toBe(true);
  });

  it('keeps one it hits from opportunity attacks alone until its next turn begins, by the newer rules', () => {
    const { battle, me, foe } = fight('5.2.1', caster('5.2.1', 'shocking-grasp'));
    doByHand(battle, me, { key: 'action/spell/shocking-grasp/0', targets: ['foe'] }, rolls([15, 20]));
    expect([canReact(foe), watching(battle, me)]).toEqual([true, []]);
    beginTurn(battle, foe, rolls());
    expect(watching(battle, me)).toEqual(['foe']);
  });

  it('tells who wears armour of metal: the monsters the older book dresses in it, and the callings that wear it', () => {
    const clad = (creature: Creature) => isWornOf(creature, 'metal', 'armour');
    const { monsters } = rulesShelf('5.1');
    expect(monsters.filter(clad).map(({ id }) => id)).toEqual(
      expect.arrayContaining(['knight', 'veteran', 'guard', 'hobgoblin', 'noble'])
    );
    expect(monsters.filter(clad)).toHaveLength(14);
    expect(
      (['fighter', 'paladin', 'cleric', 'druid', 'rogue', 'wizard'] as const).map((role) => [
        clad(adventurerOf(role, 5, '5.1')),
        clad(adventurerOf(role, 5, '5.2.1')),
      ])
    ).toEqual([
      [true, true],
      [true, true],
      [true, true],
      [false, true],
      [false, false],
      [false, false],
    ]);
  });
});
