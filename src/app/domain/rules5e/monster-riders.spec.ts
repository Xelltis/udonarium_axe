import type { Beat, Fighter } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { hasCondition, scoreOf } from '@axe/domain/rules5e/conditions';
import { inflict } from '@axe/domain/rules5e/harm';
import { restLong, restShort } from '@axe/domain/rules5e/resting';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { breakLoose, perform } from '@axe/domain/rules5e/uses';
import { othersInTheWay, stepsOf } from '@axe/domain/rules5e/walking';
import { exhaustionOf } from '@axe/domain/rules5e/weariness';
import { dealtTo, rolls } from '@axe/testing/rules5e-fights';
import { brought, does, doesTo, HIT, type Met, met, ONE, TWENTY, under, useOf } from '@axe/testing/rules5e-met';

const savesOf = (beats: readonly Beat[]): string[] =>
  beats.flatMap((beat) => (beat.is === 'save' ? [`${beat.who} ${beat.name}`] : []));
/** Has a legendary action done at `a`. */
const doesLegendary = (at: Met, name: string, ...dice: (readonly [number, number])[]): Beat[] =>
  perform(
    at.battle,
    at.foe,
    useOf(at, name, 'legendary') ?? expect.fail(`no ${name}`),
    { targets: ['a'], at: at.a.at },
    rolls(...dice)
  );
const effectOf = ({ effects }: Fighter, condition: string): object | undefined =>
  effects.find((one) => one.condition === condition);

describe('what goes by how many hit points one has left', () => {
  it('puts one with few to sleep, lays it low or kills it, and harms one with more', () => {
    const frighten = (at: Met): Met => brought(at, 'frightened');
    for (const [monster, name, few, more] of [
      ['incubus', 'Nightmare', 20, 21],
      ['sea-hag', 'Death Glare', 20, 21],
      ['solar', 'Slaying Bow', 100, 101],
    ] as const) {
      const [spent, fresh] = [few, more].map((hp) => {
        const at = frighten(met('5.2.1', monster));
        at.a.hp = hp;
        does(at, name, ...Array.from({ length: 12 }, () => [1, 8] as const), ONE);
        return at.a;
      });
      expect(fresh.hp, monster).toBeLessThan(more);
      expect(fresh.dead ?? fresh.hp === 0, monster).toBe(false);
      if (monster === 'incubus') expect([spent.hp, hasCondition(spent, 'unconscious')]).toEqual([20, true]);
      else expect([spent.hp, spent.dead === true], monster).toEqual([0, monster === 'solar']);
    }
  });

  it('asks a save of an arrow that slays only where one has few enough, once it has dealt its harm', () => {
    const shot = (hp: number, ...dice: (readonly [number, number])[]): Fighter => {
      const at = met('5.1', 'solar', { hp });
      at.a.at = 0;
      at.friend.at = 1;
      does(at, 'Slaying Longbow', HIT, ...Array.from({ length: 8 }, () => [1, 8] as const), ...dice);
      return at.a;
    };
    expect([shot(500, ONE).dead, shot(110, ONE).dead, shot(110, TWENTY).dead]).toEqual([undefined, true, undefined]);
  });

  it('drops one to nothing at a look by the older rules, however many it had', () => {
    const at = brought(met('5.1', 'sea-hag'), 'frightened');
    does(at, 'Death Glare', ONE);
    expect([at.a.hp, at.a.dead]).toEqual([0, undefined]);
    const steeled = brought(met('5.1', 'sea-hag'), 'frightened');
    does(steeled, 'Death Glare', TWENTY);
    expect(steeled.a.hp).toBe(500);
  });
});

describe('what a creature does the more to one no larger than its words have it', () => {
  it('throws it down with a shield or a bite, and leaves a larger one standing with the harm alone', () => {
    for (const [monster, name] of [
      ['gladiator', 'Shield Bash'],
      ['gibbering-mouther', 'Bite'],
    ] as const) {
      const lain = (size: 'medium' | 'large'): Met => {
        const at = met('5.2.1', monster, { size });
        does(at, name, HIT, [2, 4], [2, 4], ONE);
        return at;
      };
      const [medium, large] = [lain('medium'), lain('large')];
      expect([under(medium.a), under(large.a)], monster).toEqual([['prone'], []]);
      expect(large.a.hp, monster).toBeLessThan(500);
    }
  });

  it('slays one of any size with a bite of a mouther that brings it down', () => {
    const at = met('5.2.1', 'gibbering-mouther', { size: 'huge', hp: 5 });
    does(at, 'Bite', HIT);
    expect(at.a.dead).toBe(true);
  });

  it('tramples by the newer rules only one that lies prone', () => {
    for (const monster of ['elephant', 'mammoth']) {
      const at = met('5.2.1', monster);
      const trampled = (): string[] => savesOf(does(at, 'Trample', ONE));
      expect(trampled(), monster).toEqual([]);
      brought(at, 'prone');
      expect(trampled(), monster).toEqual(['a Trample']);
    }
  });
});

describe('the storm a kraken calls by the older rules', () => {
  it('sends three bolts, each at one it can see, on its turn as among its legendary actions', () => {
    const bolt = 'Lightning Storm (Bolt)';
    for (const calls of [does, doesLegendary]) {
      const at = met('5.1', 'kraken');
      expect(useOf(at, bolt)).toBeUndefined();
      expect(savesOf(calls(at, 'Lightning Storm'))).toEqual([]);
      const struck = [at.a, at.friend, at.a].flatMap((target) => savesOf(doesTo(at, target, bolt)));
      expect(struck).toEqual([`a ${bolt}`, `friend ${bolt}`, `a ${bolt}`]);
      expect(useOf(at, bolt)).toBeUndefined();
    }
  });
});

describe('what becomes of one a blow brings down', () => {
  it('is dead of the bite of a mouther by the newer rules, and lies dying of another', () => {
    const at = met('5.2.1', 'gibbering-mouther', { hp: 5 });
    does(at, 'Bite', HIT);
    expect(at.a.dead).toBe(true);
    const other = met('5.2.1', 'phase-spider', { hp: 12 });
    does(other, 'Bite', HIT);
    expect([other.a.dead, other.a.hp]).toEqual([undefined, 0]);
  });

  it('lies stable, poisoned and unable to move for an hour, though it is brought round', () => {
    for (const [edition, monster] of [
      ['5.1', 'giant-centipede'],
      ['5.2.1', 'phase-spider'],
    ] as const) {
      const at = met(edition, monster, { hp: 30 });
      at.a.hp = 9;
      does(at, 'Bite', HIT, ...(edition === '5.1' ? [[1, 4] as const] : []), [6, 6], [6, 6], [6, 6], ONE);
      expect([at.a.hp, at.a.steady], monster).toEqual([0, true]);
      expect(under(at.a)).toEqual(expect.arrayContaining(['paralyzed', 'poisoned']));
      expect(effectOf(at.a, 'poisoned')).toMatchObject({ turns: 600 });
    }
  });

  it('is none of that where the poison is not what brought it down', () => {
    const at = met('5.1', 'giant-centipede', { hp: 20 });
    at.a.hp = 3;
    does(at, 'Bite', HIT, [4, 4], ONE);
    expect([at.a.hp, at.a.steady, under(at.a).includes('poisoned')]).toEqual([0, undefined, false]);
  });
});

describe('a score that is taken off', () => {
  it('is down by a die of a touch, kills as it comes to nothing, and is back after the rest each book asks', () => {
    for (const [edition, name] of [
      ['5.1', 'Strength Drain'],
      ['5.2.1', 'Draining Swipe'],
    ] as const) {
      const at = met(edition, 'shadow');
      const damage = edition === '5.1' ? [[1, 6] as const, [1, 6] as const] : [[1, 6] as const];
      const beats = does(at, name, HIT, ...damage, [4, 4]);
      expect(scoreOf(at.a, 'str')).toBe(6);
      expect(beats.find(({ is }) => is === 'lowered')).toMatchObject({ who: 'a', name });
      restShort(at.a, rolls());
      expect(scoreOf(at.a, 'str')).toBe(edition === '5.1' ? 10 : 6);
      restLong(at.a, edition);
      expect(scoreOf(at.a, 'str')).toBe(10);
      does(at, name, HIT, ...damage, [4, 4]);
      does(at, name, HIT, ...damage, [4, 4]);
      expect([scoreOf(at.a, 'str'), at.a.dead]).toEqual([2, undefined]);
      does(at, name, HIT, ...damage, [4, 4]);
      expect(at.a.dead).toBe(true);
    }
  });
});

describe('a gaze that turns to stone by the older rules', () => {
  it('is asked as one begins its turn near, and is stone at once where it fails by five or more', () => {
    for (const [face, conditions] of [
      [9, ['petrified']],
      [10, ['restrained']],
      [14, []],
    ] as const) {
      const at = met('5.1', 'medusa');
      at.a.effects.push({ name: 'x', from: 'a', boon: { stares: true } });
      beginTurn(at.battle, at.a, rolls([face, 20]));
      expect(under(at.a)).toEqual(conditions);
    }
  });

  it('is asked of nobody who does not see it, nor by one that can do nothing', () => {
    const blind = met('5.1', 'medusa');
    blind.a.effects.push({ name: 'x', from: 'friend', condition: 'blinded' });
    expect(savesOf(beginTurn(blind.battle, blind.a, rolls(ONE)))).toEqual([]);
    const still = met('5.1', 'medusa');
    still.foe.effects.push({ name: 'x', from: 'friend', condition: 'stunned' });
    expect(savesOf(beginTurn(still.battle, still.a, rolls(ONE)))).toEqual([]);
    const own = met('5.1', 'medusa');
    own.a.side = own.foe.side;
    expect(savesOf(beginTurn(own.battle, own.a, rolls(ONE)))).toEqual([]);
  });
});

describe('one that is thrown', () => {
  it('flies a way a die has it, is hurt by how far it went, and lies prone', () => {
    const at = met('5.1', 'air-elemental');
    at.friend.at = 0;
    at.a.at = at.foe.at;
    const from = at.a.at;
    does(at, 'Whirlwind', [1, 8], [1, 8], [1, 8], ONE, [7, 8]);
    expect(from - at.a.at).toBe(4);
    expect(under(at.a)).toEqual(['prone']);
    expect(500 - at.a.hp).toBe(3 + 2 + 2 * 4);
  });

  it('stops against whoever it is thrown at, who takes as much where it does not get out of the way', () => {
    for (const [face, taken] of [
      [ONE, true],
      [TWENTY, false],
    ] as const) {
      const at = met('5.1', 'air-elemental');
      at.a.at = at.foe.at;
      at.friend.at = at.a.at - 3;
      does(at, 'Whirlwind', [1, 8], [1, 8], [1, 8], ONE, [7, 8], [6, 6], face);
      expect(at.a.at).toBe(at.friend.at + 1);
      expect([500 - at.friend.hp, under(at.friend)]).toEqual(taken ? [6, ['prone']] : [0, []]);
    }
  });

  it('counts how far it went alone, and not the way of what hangs on it', () => {
    const at = met('5.1', 'air-elemental');
    [at.foe.at, at.a.at, at.friend.at] = [103, 103, 83];
    const cling = { festers: { clings: true, damage: [] } };
    inflict(at.battle, at.friend, at.a, cling, { name: 'Proboscis', by: 'friend' }, {}, rolls());
    does(at, 'Whirlwind', [1, 8], [1, 8], [1, 8], ONE, [7, 8]);
    expect([at.a.at, at.friend.at === 83, 500 - at.a.hp]).toEqual([100, false, 3 + 2 + 4]);
  });

  it('is thrown only where it is held, and is put down as far off as it may be by the newer rules', () => {
    const older = met('5.1', 'kraken');
    older.friend.at = 0;
    const thrown = (at: Met): number => {
      const before = at.a.at;
      does(at, 'Fling', ONE, ONE, ONE, ONE, ONE, ONE);
      return Math.abs(before - at.a.at);
    };
    expect(thrown(older)).toBe(0);
    does(older, 'Tentacle', HIT);
    expect(thrown(older)).toBeGreaterThan(0);
    expect(under(older.a)).toEqual(['prone']);
    const newer = met('5.2.1', 'kraken');
    newer.friend.at = 0;
    does(newer, 'Tentacle', HIT);
    does(newer, 'Fling', ...Array.from({ length: 4 }, () => [2, 8] as const), ONE);
    expect(under(newer.a)).toEqual(['prone']);
    expect(500 - newer.a.hp).toBeGreaterThan(8);
    expect(newer.a.at).not.toBe(newer.foe.at - 1);
  });

  it('is pulled in on losing a contest of strength, and stays on winning or tying it', () => {
    const pulled = (mine: number, theirs: number): number => {
      const at = met('5.1', 'merrow');
      at.a.at = at.foe.at - 4;
      at.friend.at = 0;
      const before = at.a.at;
      does(at, 'Harpoon', HIT, [1, 6], [1, 6], [theirs, 20], [mine, 20]);
      return at.a.at - before;
    };
    expect(pulled(1, 20)).toBeGreaterThan(0);
    expect([pulled(20, 1), pulled(18, 14)]).toEqual([0, 0]);
  });
});

describe('what answers one that begins its turn near', () => {
  it('frightens it till the end of that turn, once a round, where it sees what it is shown', () => {
    for (const [edition, name] of [
      ['5.1', 'Unnerving Mask'],
      ['5.2.1', 'Unnerving Gaze'],
    ] as const) {
      const at = met(edition, 'chain-devil');
      const beats = beginTurn(at.battle, at.a, rolls(ONE));
      expect(beats).toContainEqual(expect.objectContaining({ is: 'use', who: 'foe', name, as: 'reaction' }));
      expect(under(at.a)).toEqual(['frightened']);
      endTurn(at.battle, at.a, rolls());
      expect(under(at.a)).toEqual([]);
      expect(savesOf(beginTurn(at.battle, at.friend, rolls(ONE)))).toEqual([]);
      beginTurn(at.battle, at.foe, rolls());
      expect(savesOf(beginTurn(at.battle, at.foe, rolls()))).toEqual([]);
      expect(savesOf(beginTurn(at.battle, at.friend, rolls(ONE)))).toEqual([`friend ${name}`]);
    }
  });

  it('leaves one be that made the save, by the newer rules, and one further off', () => {
    const at = met('5.2.1', 'chain-devil');
    beginTurn(at.battle, at.a, rolls(TWENTY));
    beginTurn(at.battle, at.foe, rolls());
    expect(savesOf(beginTurn(at.battle, at.a, rolls(ONE)))).toEqual([]);
    at.friend.at = 0;
    at.a.at = at.foe.at - 7;
    beginTurn(at.battle, at.foe, rolls());
    expect(savesOf(beginTurn(at.battle, at.friend, rolls(ONE)))).toEqual([]);
  });
});

describe('what is about a creature', () => {
  it('is all of it asked of one beginning its turn there, each for itself', () => {
    const at = met('5.1', 'gibbering-mouther');
    expect(savesOf(beginTurn(at.battle, at.a, rolls(ONE, ONE, [1, 8])))).toEqual(['a Aberrant Ground', 'a Gibbering']);
    at.a.at = at.foe.at - 4;
    expect(savesOf(beginTurn(at.battle, at.a, rolls(ONE, [1, 8])))).toEqual(['a Gibbering']);
  });

  it('has one that hears a mouther babble do as a die has it in that turn', () => {
    for (const [face, does] of [
      [4, 'still'],
      [5, 'wander'],
      [7, 'strike'],
    ] as const) {
      const at = met('5.2.1', 'gibbering-mouther');
      const beats = beginTurn(at.battle, at.a, rolls(ONE, [face, 8]));
      expect(beats).toContainEqual(expect.objectContaining({ is: 'addled', who: 'a', die: 8, face, does }));
    }
  });

  it('is hard to walk over within so many feet of a mouther', () => {
    const at = met('5.2.1', 'gibbering-mouther');
    at.a.at = at.foe.at - 5;
    const steps = stepsOf(at.battle, at.a, othersInTheWay(at.battle, at.a));
    const cost = (cells: number): number => steps.cost(at.foe.at - cells - 1, at.foe.at - cells);
    expect([cost(4), cost(3), cost(2)]).toEqual([5, 5, 10]);
  });

  it('is of its foes alone where the words let it choose them, and of nobody while it can do nothing', () => {
    const at = met('5.2.1', 'pit-fiend');
    expect(savesOf(beginTurn(at.battle, at.a, rolls(ONE)))).toEqual(['a Fear Aura']);
    at.friend.side = 'foes';
    expect(savesOf(beginTurn(at.battle, at.friend, rolls(ONE)))).toEqual([]);
    at.foe.effects.push({ name: 'x', from: 'a', condition: 'incapacitated' });
    expect(savesOf(beginTurn(at.battle, at.a, rolls(ONE)))).toEqual([]);
  });
});

describe('fear that ends out of sight', () => {
  it('is over as one ends its turn where a wall is between it and the one it fears', () => {
    const ground = openGround(20, 20);
    const at = met('5.2.1', 'nalfeshnee', {}, { ground });
    does(at, 'Horror Nimbus', ...Array.from({ length: 8 }, () => [1, 6] as const), ONE, ONE);
    expect(under(at.a)).toEqual(['frightened']);
    endTurn(at.battle, at.a, rolls());
    expect(under(at.a)).toEqual(['frightened']);
    const cells = Uint16Array.from(ground.cells);
    for (let row = 0; row < 20; row++) cells[row * 20 + 6] = GROUND.solid | GROUND.opaque;
    at.battle.ground = { ...ground, cells };
    at.a.at = at.foe.at - 5;
    endTurn(at.battle, at.a, rolls());
    expect(under(at.a)).toEqual([]);
  });
});

describe('what a blow or a spell of a creature does the more', () => {
  it('drags one no larger than it may be along, and leaves a larger one where it is', () => {
    const moved = (size: 'medium' | 'huge'): number => {
      const at = met('5.2.1', 'chain-devil', { size });
      at.friend.at = 0;
      at.a.at = at.foe.at - 6;
      const before = at.a.at;
      does(at, 'Conjure Infernal Chain', [1, 4], [1, 4], ONE);
      expect(under(at.a)).toEqual(['restrained']);
      return at.a.at - before;
    };
    expect([moved('medium') > 0, moved('huge')]).toEqual([true, 0]);
  });

  it('shakes the ground about a tarrasque once it has moved, whoever is there', () => {
    const at = met('5.2.1', 'tarrasque', { size: 'medium' }, { friend: { size: 'large' } });
    at.a.holding = 'bless';
    at.friend.holding = 'bane';
    expect(useOf(at, 'World-Shaking Movement (Shock Wave)')).toBeUndefined();
    doesLegendary(at, 'World-Shaking Movement');
    const wave = useOf(at, 'World-Shaking Movement (Shock Wave)') ?? expect.fail('no shock wave');
    perform(at.battle, at.foe, wave, {}, rolls());
    expect([under(at.a), under(at.friend)]).toEqual([['prone'], []]);
    expect([at.a.holding, at.friend.holding]).toEqual([undefined, undefined]);
    expect(useOf(at, 'World-Shaking Movement', 'legendary')).toBeUndefined();
    beginTurn(at.battle, at.foe, rolls());
    expect(useOf(at, 'World-Shaking Movement', 'legendary')).toBeDefined();
  });

  it('gives an aboleth back what it draws out of one it has charmed', () => {
    const at = met('5.1', 'aboleth');
    at.foe.hp = 1;
    expect(dealtTo(doesLegendary(at, 'Psychic Drain'), 'a')).toEqual({});
    at.foe.legendaryUsed = 0;
    brought(at, 'charmed');
    const beats = doesLegendary(at, 'Psychic Drain', [2, 6], [2, 6], [2, 6]);
    expect([dealtTo(beats, 'a'), savesOf(beats), at.foe.hp]).toEqual([{ psychic: 6 }, [], 7]);
    const newer = met('5.2.1', 'aboleth');
    newer.foe.hp = 1;
    doesLegendary(newer, 'Psychic Drain', [4, 10]);
    expect(newer.foe.hp).toBe(5);
  });

  it('breathes one weak of arm, so that it rolls badly with its strength and strikes the lighter', () => {
    const at = met('5.2.1', 'adult-gold-dragon');
    does(at, 'Weakening Breath', ONE);
    expect(at.a.effects.find(({ boon }) => boon?.testsBadly)?.boon).toMatchObject({
      testsBadly: ['str'],
      harmLess: '1d6',
    });
    endTurn(at.battle, at.a, rolls(TWENTY));
    expect(at.a.effects.length).toBe(1);
  });

  it('hides one that turns itself unseen till it strikes or loses hold of it', () => {
    const at = met('5.1', 'sprite');
    does(at, 'Invisibility');
    expect([hasCondition(at.foe, 'invisible'), at.foe.holding]).toEqual([true, 'Invisibility']);
    does(at, 'Longsword', HIT, HIT);
    expect(hasCondition(at.foe, 'invisible')).toBe(false);
    const other = met('5.1', 'imp');
    does(other, 'Invisibility');
    inflict(other.battle, other.a, other.foe, { unholds: true }, { name: 'x', by: 'a' }, {}, rolls());
    expect(hasCondition(other.foe, 'invisible')).toBe(false);
  });
});

describe('what a creature that drags one about leaves it', () => {
  it('lets it go with all that came of the grip', () => {
    const at = met('5.2.1', 'animated-rug-of-smothering');
    does(at, 'Smother (Grapple)', HIT);
    expect(dealtTo(beginTurn(at.battle, at.a, rolls([6, 6], [6, 6])), 'a')).toEqual({ bludgeoning: 15 });
    breakLoose(at.battle, at.a, rolls(TWENTY));
    expect([at.a.effects, exhaustionOf(at.a)]).toEqual([[], 0]);
  });
});
