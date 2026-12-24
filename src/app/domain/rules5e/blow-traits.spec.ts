import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { rangeOfBlow } from '@axe/domain/rules5e/battle-rolls';
import { strike } from '@axe/domain/rules5e/blows';
import { outlookOf, takeLegendary, takeStep } from '@axe/domain/rules5e/choose';
import { feetLeft, LOSES_TURN, speedOf } from '@axe/domain/rules5e/conditions';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { ONE } from '@axe/testing/rules5e-met';
import { describe, expect, it } from 'vitest';

type Seat = [id: string, creature: Creature, col: number, row: number];

/** A monster of the books at (8, 5), one of its own at (7, 6), and one it is against with a great many hit points at (7, 5). */
function against(edition: RulesEdition, monster: string, ...others: Seat[]) {
  const battle = battleOf(
    [
      ['foe', rulesShelf(edition).monster(monster), 8, 5],
      ['a', dummy({ hp: 500 }), 7, 5],
      ['foe-2', dummy({ hp: 50 }), 7, 6],
      ...others,
    ],
    { edition }
  );
  const [foe, a, mate] = ['foe', 'a', 'foe-2'].map((id) => fighterIn(battle, id));
  return { battle, foe, a, mate };
}

const blowOf = ({ creature }: Fighter, name: string): AttackAction =>
  creature.actions!.find((one): one is AttackAction => one.kind === 'attack' && one.name === name)!;

/** Has a fighter strike another with something of its own, every die coming up in the middle, and tells what that dealt. */
function hits(battle: Battle, by: Fighter, name: string, target: Fighter) {
  return dealtTo(strike(battle, by, blowOf(by, name), target, rolls()), target.id);
}

const surprise = (one: Fighter): unknown => one.effects.push({ name: LOSES_TURN, from: one.id });

describe('the sneak attack of a spy or an assassin', () => {
  it('is dealt with a friend beside its target that can act, once in anybody’s turn', () => {
    for (const [who, more] of [
      ['spy', 8],
      ['assassin', 16],
    ] as const) {
      const { battle, foe, a, mate } = against('5.1', who);
      battle.round = 2;
      const plain = hits(battle, foe, 'Shortsword', a).piercing - more;
      expect(plain).toBeGreaterThan(0);
      expect(hits(battle, foe, 'Shortsword', a).piercing).toBe(plain);
      beginTurn(battle, a, rolls());
      expect(hits(battle, foe, 'Shortsword', a).piercing).toBe(plain + more);
      beginTurn(battle, foe, rolls());
      mate.effects.push({ name: 'x', from: 'a', condition: 'incapacitated' });
      expect(hits(battle, foe, 'Shortsword', a).piercing).toBe(plain);
    }
  });

  it('is dealt with advantage where nobody is by, and never with disadvantage', () => {
    const { battle, foe, a, mate } = against('5.1', 'spy');
    foe.effects.push({ name: 'x', from: 'a', condition: 'poisoned' });
    expect(hits(battle, foe, 'Shortsword', a).piercing).toBe(6);
    foe.effects = [];
    mate.at += 60;
    expect(hits(battle, foe, 'Shortsword', a).piercing).toBe(6);
    a.effects.push({ name: 'x', from: 'foe', condition: 'restrained' });
    expect(hits(battle, foe, 'Shortsword', a).piercing).toBe(14);
  });

  it('is an adventurer’s with what it strikes with dexterity or shoots alone, and never with a spell', () => {
    const club = dummy().actions![0] as AttackAction;
    const thief = dummy({
      traits: [{ name: 'Sneak Attack', text: '', does: 'sneakAttack', dice: '2d6' }],
      actions: [
        { ...club, name: 'Mace', by: 'str', plus: 0 },
        { ...club, name: 'Shortsword', by: 'dex', plus: 0 },
        { ...club, name: 'Longbow', to: 'ranged', range: [150, 600], by: 'str', plus: 0 },
      ],
    });
    const { battle, foe: target, a } = against('5.1', 'spy', ['b', thief, 9, 5]);
    const b = fighterIn(battle, 'b');
    const dice = (name: string, magical?: boolean): number => {
      b.spent.sneaked = undefined;
      target.hp = 500;
      const beats = strike(battle, b, blowOf(b, name), target, rolls(), { magical });
      return Object.values(dealtTo(beats, target.id)).reduce((sum, one) => sum + one, 0);
    };
    expect(a.side).toBe(b.side);
    expect([dice('Mace'), dice('Shortsword'), dice('Shortsword', true)]).toEqual([6, 14, 6]);
    b.at += 40;
    expect(dice('Longbow')).toBe(14);
  });
});

describe('what a hobgoblin deals beside a friend', () => {
  it('is dealt once a turn to a creature a friend that can act stands beside, in the turns of others too', () => {
    const { battle, foe, a, mate } = against('5.1', 'hobgoblin');
    expect([1, 2].map(() => hits(battle, foe, 'Longsword', a).slashing)).toEqual([14, 6]);
    beginTurn(battle, a, rolls());
    expect([1, 2].map(() => hits(battle, foe, 'Longsword', a).slashing)).toEqual([14, 6]);
    beginTurn(battle, foe, rolls());
    mate.effects.push({ name: 'x', from: 'a', condition: 'stunned' });
    expect(hits(battle, foe, 'Longsword', a).slashing).toBe(6);
    mate.effects = [];
    foe.at -= 60;
    expect(hits(battle, foe, 'Longbow', a).piercing).toBe(14);
  });

  it('is what a hobgoblin that chooses for itself reckons with', () => {
    const { battle, foe, a, mate } = against('5.1', 'hobgoblin');
    const harm = () => outlookOf(battle, foe, blowOf(foe, 'Longsword'), a).harm;
    expect(harm()).toBeCloseTo(5.5 + 7);
    mate.at += 60;
    expect(harm()).toBeCloseTo(5.5);
  });
});

describe('what the surprised take', () => {
  it('is more of each hit in the first round, from a bugbear or a doppelganger', () => {
    for (const [who, name, more] of [
      ['bugbear', 'Morningstar', 8],
      ['doppelganger', 'Slam', 12],
    ] as const) {
      const { battle, foe, a } = against('5.1', who);
      const dealt = () => Object.values(hits(battle, foe, name, a))[0];
      const plain = dealt();
      surprise(a);
      expect([dealt(), dealt()]).toEqual([plain + more, plain + more]);
      battle.round = 2;
      expect(dealt()).toBe(plain);
    }
  });

  it('is a critical hit each time from an assassin, whose estimate has it so', () => {
    const { battle, foe, a, mate } = against('5.1', 'assassin');
    mate.at += 60;
    battle.order = ['a', 'foe', 'foe-2'];
    const crits = () =>
      strike(battle, foe, blowOf(foe, 'Shortsword'), a, rolls()).some((beat) => beat.is === 'attack' && beat.crit);
    const harm = () => outlookOf(battle, foe, blowOf(foe, 'Shortsword'), a).harm;
    const plain = harm();
    expect(crits()).toBe(false);
    surprise(a);
    expect(harm()).toBeCloseTo(plain + 3.5);
    expect(crits()).toBe(true);
    a.creature = dummy({ hp: 500, traits: [{ name: 'Adamantine', text: '', does: 'critProof' }] });
    expect(crits()).toBe(false);
  });
});

describe('the divine eminence of a priest', () => {
  it('has its blows from near deal radiant damage till the turn ends, more of it out of a higher slot', () => {
    const { battle, foe, a } = against('5.1', 'priest');
    const slots = usesOf(battle, foe, 'bonus').flatMap(({ cast }) =>
      cast?.spell.id === 'divine-eminence' ? [cast.slot] : []
    );
    expect(slots).toEqual([1, 2, 3]);
    doByHand(battle, foe, { key: 'bonus/spell/divine-eminence/2' }, rolls());
    expect(foe.used['slot:2']).toBe(1);
    expect([1, 2].map(() => hits(battle, foe, 'Mace', a))).toEqual([
      { bludgeoning: 4, radiant: 16 },
      { bludgeoning: 4, radiant: 16 },
    ]);
    endTurn(battle, foe, rolls());
    expect(hits(battle, foe, 'Mace', a)).toEqual({ bludgeoning: 4 });
  });

  it('is no spell, and keeps it from casting none out of a slot', () => {
    const { battle, foe } = against('5.1', 'priest');
    doByHand(battle, foe, { key: 'bonus/spell/divine-eminence/1' }, rolls());
    expect(usesOf(battle, foe, 'action').some(({ cast }) => cast?.spell.id === 'guiding-bolt')).toBe(true);
  });

  it('is called on by a priest that chooses for itself before it strikes, and not without anybody in its reach', () => {
    const creature = rulesShelf('5.1').monster('priest');
    const armed = { ...creature, traits: creature.traits!.filter(({ name }) => name !== 'Spellcasting') };
    const steps = (at: number): string[] => {
      const { battle, foe, a, mate } = against('5.1', 'priest');
      foe.creature = armed;
      a.at = at;
      mate.at += 60;
      const names: string[] = [];
      for (let step = takeStep(battle, foe, rolls()); step && names.length < 6; step = takeStep(battle, foe, rolls())) {
        for (const beat of step) {
          if (beat.is === 'use') names.push(beat.name);
          if (beat.is === 'attack') names.push(beat.name);
          if (beat.is === 'walk') names.push('walk');
        }
      }
      return names;
    };
    expect(steps(5 * 20 + 7).slice(0, 2)).toEqual(['Divine Eminence', 'Mace']);
    expect(steps(5 * 20 + 4).slice(0, 3)).toEqual(['walk', 'Divine Eminence', 'Mace']);
    expect(steps(19 * 20)).not.toContain('Divine Eminence');
  });
});

/** Has a fighter take its turn by itself to its end, or so many steps of it, and tells each walk and each use and blow by name. */
function turnOf(battle: Battle, fighter: Fighter, most = 8): Beat[] {
  const beats: Beat[] = [];
  for (let nth = 0; nth < most; nth++) {
    const step = takeStep(battle, fighter, rolls());
    if (!step) break;
    beats.push(...step);
  }
  return beats;
}

describe('what lets a creature go some way before its blow', () => {
  it('has a gnoll of the older rules go for another once it felled one from near in its turn', () => {
    const { battle, foe, a, mate } = against('5.1', 'gnoll');
    mate.side = 'party';
    const may = () => handUsesOf(battle, foe).find(({ key }) => key === 'bonus/deed/Rampage')?.isReady;
    foe.spent.action = true;
    hits(battle, foe, 'Spear', a);
    expect(may()).toBe(false);
    a.hp = 1;
    hits(battle, foe, 'Spear', a);
    expect(may()).toBe(true);
    foe.spent.feet = 30;
    doByHand(battle, foe, { key: 'bonus/deed/Rampage' }, rolls());
    expect(feetLeft(battle, foe)).toBe(15);
    expect(usesOf(battle, foe, 'action').map(({ action }) => action.name)).toEqual(['Bite']);
    beginTurn(battle, foe, rolls());
    expect(may()).toBe(false);
  });

  it('is for one that was up and is not, and by the newer rules for one bloodied that it did harm', () => {
    const { battle, foe, a } = against('5.1', 'gnoll');
    a.creature = dummy({ hp: 500 });
    a.hp = 0;
    hits(battle, foe, 'Spear', a);
    expect(foe.spent.felled).toBeUndefined();
    const newer = against('5.2.1', 'gnoll-warrior');
    newer.a.hp = 100;
    newer.a.creature = dummy({ hp: 500, immune: ['piercing', 'slashing', 'bludgeoning'] });
    hits(newer.battle, newer.foe, 'Rend', newer.a);
    expect(newer.foe.spent.blooded).toBeUndefined();
    newer.a.creature = dummy({ hp: 500 });
    hits(newer.battle, newer.foe, 'Rend', newer.a);
    expect(newer.foe.spent.blooded).toBe(true);
  });

  it('is not for one a gnoll felled from afar', () => {
    const { battle, foe, a } = against('5.1', 'gnoll');
    a.hp = 1;
    a.at -= 6;
    expect(rangeOfBlow(blowOf(foe, 'Longbow'), 35)?.far).toBe(true);
    hits(battle, foe, 'Longbow', a);
    expect(a.hp).toBe(0);
    expect(foe.spent.felled).toBeUndefined();
  });

  it('gives a creature that chooses for itself half its speed more, by either rules, and no more than that', () => {
    const went = (edition: RulesEdition, monster: string, blow: string, far: number, hp: number) => {
      const { battle, foe, a, mate } = against(edition, monster);
      mate.side = 'party';
      mate.at = 5 * 20 + 9 + far;
      foe.spent.action = true;
      foe.spent.feet = speedOf(battle, foe);
      a.maxHp = 500;
      a.hp = hp;
      hits(battle, foe, blow, a);
      a.gone = true;
      const beats = turnOf(battle, foe);
      return beats.some((beat) => beat.is === 'attack' && beat.target === 'foe-2');
    };
    for (const [edition, monster, blow, hp] of [
      ['5.1', 'gnoll', 'Spear', 1],
      ['5.2.1', 'gnoll-warrior', 'Rend', 100],
    ] as const) {
      expect(went(edition, monster, blow, 3, hp)).toBe(true);
      expect(went(edition, monster, blow, 4, hp)).toBe(false);
      expect(went(edition, monster, blow, 3, 500)).toBe(false);
    }
  });

  it('has a legendary creature weigh each of its actions by itself, by what it costs', () => {
    const { battle, foe } = against('5.2.1', 'unicorn');
    const hoof = blowOf(foe, 'Hooves');
    const kick = (name: string, dice: string, cost?: number): AttackAction => ({
      ...hoof,
      name,
      hit: { damage: [{ dice, type: 'bludgeoning' }] },
      ...(cost ? { cost } : {}),
    });
    foe.creature = { ...foe.creature, legendary: [kick('Great', '10d6', 3), kick('Small', '5d6')] };
    battle.turn = 'a';
    expect(takeLegendary(battle, foe, rolls())[0]).toMatchObject({ is: 'use', name: 'Small' });
  });

  it('has a sphinx teleport beside one it sees no farther off than thirty feet, and claw it', () => {
    const prowled = (away: number) => {
      const { battle, foe, a, mate } = against('5.2.1', 'sphinx-of-lore');
      foe.creature = {
        ...foe.creature,
        legendary: foe.creature.legendary!.filter(({ name }) => name === 'Arcane Prowl'),
      };
      foe.at = 5 * 20 + 1;
      mate.at = 5 * 20;
      mate.effects.push({ name: 'x', from: 'foe', condition: 'grappled' });
      a.at = 5 * 20 + 3 + away;
      battle.turn = 'a';
      return { beats: takeLegendary(battle, foe, rolls()), foe, a, mate };
    };
    const { beats, foe, a, mate } = prowled(6);
    expect(beats.map((beat) => beat.is).slice(0, 4)).toEqual(['use', 'walk', 'condition', 'attack']);
    expect(beats.find((beat) => beat.is === 'walk')).toMatchObject({ how: 'step', way: [101, foe.at] });
    expect(a.hp).toBeLessThan(500);
    expect(mate.effects).toEqual([]);
    expect(prowled(12).beats).toEqual([]);
  });

  it('has a unicorn charge off from beside somebody, who gets no blow at it for that', () => {
    const { battle, foe, a, mate } = against('5.2.1', 'unicorn');
    const only = foe.creature.legendary!.filter(({ name }) => name === 'Charging Horn');
    foe.creature = { ...foe.creature, legendary: only };
    a.creature = dummy({ ac: 40, hp: 500 });
    mate.side = 'party';
    mate.at = 5 * 20 + 14;
    battle.turn = 'a';
    const beats = takeLegendary(battle, foe, rolls());
    expect(beats.flatMap((beat) => (beat.is === 'attack' ? [beat.target] : []))).toEqual(['foe-2']);
    expect(beats.some((beat) => beat.is === 'walk')).toBe(true);
    expect(a.reacted).toBeFalsy();
    expect(foe.spent.slipped).toBeUndefined();
  });
});

describe('what a creature’s body does to those who strike it', () => {
  it('is dealt from five feet by the older rules, and by the newer to whoever hits a pudding however far off', () => {
    const dealt = (edition: RulesEdition, monster: string, away: number) => {
      const reach = { ...(dummy().actions![0] as AttackAction), reach: 10 };
      const { battle, foe, a } = against(edition, monster);
      a.creature = dummy({ hp: 500, actions: [reach] });
      a.at -= away;
      return dealtTo(strike(battle, a, reach, foe, rolls([19, 20])), 'a');
    };
    expect(dealt('5.1', 'black-pudding', 0)).toEqual({ acid: 5 });
    expect(dealt('5.1', 'black-pudding', 1)).toEqual({});
    expect(dealt('5.2.1', 'black-pudding', 0)).toEqual({ acid: 5 });
    expect(dealt('5.2.1', 'black-pudding', 1)).toEqual({ acid: 5 });
    expect(dealt('5.1', 'fire-elemental', 0)).toEqual({ fire: 6 });
    expect(dealt('5.1', 'balor', 0)).toEqual({ fire: 12 });
    expect(dealt('5.1', 'azer', 0)).toEqual({ fire: 6 });
    expect(dealt('5.1', 'barbed-devil', 0)).toEqual({});
  });

  it('is dealt by the barbs of a devil as its turn begins to whoever grapples it, and by the newer rules to those it grapples', () => {
    for (const [edition, held] of [
      ['5.1', {}],
      ['5.2.1', { piercing: 6 }],
    ] as const) {
      const { battle, foe, a } = against(edition, 'barbed-devil');
      expect(dealtTo(beginTurn(battle, foe, rolls()), 'a')).toEqual({});
      a.effects.push({ name: 'x', from: 'foe', condition: 'grappled' });
      expect(dealtTo(beginTurn(battle, foe, rolls()), 'a')).toEqual(held);
      a.effects = [];
      foe.effects.push({ name: 'x', from: 'a', condition: 'grappled' });
      expect(dealtTo(beginTurn(battle, foe, rolls()), 'a')).toEqual({ piercing: 6 });
    }
  });

  it('is an aura of fire ten feet about a fire elemental, by the newer rules, that sets those in it burning', () => {
    const { battle, foe, a, mate } = against('5.2.1', 'fire-elemental');
    a.at -= 1;
    mate.at -= 2;
    const beats: Beat[] = endTurn(battle, foe, rolls());
    expect([dealtTo(beats, 'a'), dealtTo(beats, 'foe-2')]).toEqual([{ fire: 6 }, {}]);
    expect(dealtTo(beginTurn(battle, a, rolls()), 'a')).toEqual({ fire: 3 });
  });
});

describe('the babble of a gibbering mouther', () => {
  it('is kept up by the older rules only while it sees somebody', () => {
    const asked = (edition: RulesEdition) => {
      const { battle, foe, a } = against(edition, 'gibbering-mouther');
      foe.effects.push({ name: 'x', from: 'a', condition: 'blinded' });
      return beginTurn(battle, a, rolls(ONE, ONE)).some((beat) => beat.is === 'save' && beat.name === 'Gibbering');
    };
    expect([asked('5.1'), asked('5.2.1')]).toEqual([false, true]);
  });
});
