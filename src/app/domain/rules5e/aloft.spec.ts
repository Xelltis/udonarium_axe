import { keptOf } from '@axe/domain/adventure/run-board';
import { landAll, letFall } from '@axe/domain/rules5e/aloft';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { hasCondition } from '@axe/domain/rules5e/battle';
import { feetBetween, GROUND } from '@axe/domain/rules5e/battle-ground';
import { areaOfSpell, caughtIn } from '@axe/domain/rules5e/blows';
import { doByHand } from '@axe/domain/rules5e/hand';
import { hurt } from '@axe/domain/rules5e/harm';
import { clearAfterFight } from '@axe/domain/rules5e/resting';
import type { Creature, RulesEdition, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

/** One who casts the spells given, with slots of every level. */
function caster(edition: RulesEdition, ...ids: string[]): Creature {
  const spells: SpellsAction = {
    kind: 'spells',
    name: 'Spellcasting',
    text: '',
    ability: 'wis',
    dc: 13,
    bonus: 5,
    spells: ids.map((spell) => ({ spell, slot: rulesShelf(edition).spellOf(spell)!.level })),
    slots: Object.fromEntries(Array.from({ length: 9 }, (_, at) => [at + 1, 4])),
  };
  return dummy({ hp: 200, actions: [...dummy().actions!, spells] });
}

/** A caster beside a foe held up so many feet off the ground. */
function fight(up: number, foe: Partial<Creature> = {}, ...spells: string[]) {
  const battle = battleOf([
    ['me', caster('5.2.1', ...spells), 5, 5],
    ['foe', dummy({ hp: 200, ...foe }), 6, 5],
  ]);
  const held = fighterIn(battle, 'foe');
  held.up = up || undefined;
  return { battle, me: fighterIn(battle, 'me'), foe: held };
}

/** Whom an area of a spell put at a cell catches. */
function caughtBy(battle: Battle, me: Fighter, spell: string, at: number): string[] {
  const area = areaOfSpell(battle.spellOf(spell)!)!;
  return caughtIn(battle, me, area, at, {}, false).caught.map(({ id }) => id);
}

/** Holds one up off the ground, as a spell lifting it does. */
function holdUp(one: Fighter): void {
  one.effects.push({ name: 'telekinesis', from: 'me', holdsUp: true });
}

const seen = (beats: readonly Beat[]) => beats.filter(({ is }) => is === 'fall' || is === 'rise');

describe('the feet between those held up off the ground', () => {
  it('counts the feet one above another as those side by side, the more of the two', () => {
    const { battle, me, foe } = fight(30);
    const { grid } = battle.ground;
    expect(feetBetween(grid, me, foe)).toBe(30);
    foe.up = 5;
    expect(feetBetween(grid, me, foe)).toBe(5);
    foe.at = me.at;
    expect([feetBetween(grid, me, foe), feetBetween(grid, foe, me)]).toEqual([5, 5]);
    expect(feetBetween(grid, { at: me.at, span: 2 }, foe)).toBe(0);
    expect(feetBetween(grid, { at: me.at, span: 2 }, { ...foe, up: 15 })).toBe(10);
  });

  it('lets no blow with a reach of five feet strike one thirty feet up, and one five feet up', () => {
    const high = fight(30);
    expect(doByHand(high.battle, high.me, { key: 'action/blow/Club', targets: ['foe'] }, rolls())).toBeNull();
    const low = fight(5);
    expect(doByHand(low.battle, low.me, { key: 'action/blow/Club', targets: ['foe'] }, rolls())).not.toBeNull();
  });
});

describe('how high an area reaches', () => {
  it.each([
    ['fireball', 20, true],
    ['fireball', 25, false],
    ['moonbeam', 35, true],
    ['moonbeam', 40, false],
    ['flame-strike', 35, true],
    ['flame-strike', 40, false],
    ['grease', 5, true],
    ['grease', 10, false],
    ['thunderwave', 10, true],
    ['thunderwave', 15, false],
  ] as const)('reaches up to one of %s %d feet up: %s', (spell, up, caught) => {
    const { battle, me, foe } = fight(up);
    expect(caughtBy(battle, me, spell, foe.at).includes('foe')).toBe(caught);
  });

  it('reaches as far above or below whoever makes it as a cone goes out from it', () => {
    const { battle, me, foe } = fight(15);
    expect(caughtBy(battle, me, 'burning-hands', foe.at)).toEqual(['foe']);
    foe.up = 20;
    expect(caughtBy(battle, me, 'burning-hands', foe.at)).toEqual([]);
    me.up = 10;
    expect(caughtBy(battle, me, 'burning-hands', foe.at)).toEqual(['foe']);
  });

  it('reaches about its caster as high as it reaches around, from where its caster is held up', () => {
    const { battle, me, foe } = fight(15, {}, 'spirit-guardians');
    holdUp(foe);
    doByHand(battle, me, { key: 'action/spell/spirit-guardians/3' }, rolls());
    const asked = (beats: readonly Beat[]) => beats.some((beat) => beat.is === 'save' && beat.who === 'foe');
    expect(asked(endTurn(battle, foe, rolls()))).toBe(true);
    foe.up = 20;
    expect(asked(endTurn(battle, foe, rolls()))).toBe(false);
    const lifted = fight(20, {}, 'spirit-guardians');
    holdUp(lifted.foe);
    holdUp(lifted.me);
    lifted.me.up = 10;
    doByHand(lifted.battle, lifted.me, { key: 'action/spell/spirit-guardians/3' }, rolls());
    expect(asked(endTurn(lifted.battle, lifted.foe, rolls()))).toBe(true);
  });

  it('reaches from the ground where it was put, though its caster is held up', () => {
    const { battle, me, foe } = fight(0, {}, 'stinking-cloud');
    holdUp(me);
    me.up = 30;
    doByHand(battle, me, { key: 'action/spell/stinking-cloud/3', at: foe.at }, rolls());
    expect(beginTurn(battle, foe, rolls()).some((beat) => beat.is === 'save' && beat.who === 'foe')).toBe(true);
  });

  it('bursts about one held up as high as it is held, and not on those under it', () => {
    const askedOf = (up: number): string[] => {
      const battle = battleOf([
        ['me', caster('5.2.1', 'ice-knife'), 5, 5],
        ['foe', dummy({ hp: 200 }), 8, 5],
        ['foe2', dummy({ hp: 200 }), 9, 5],
      ]);
      const foe = fighterIn(battle, 'foe');
      holdUp(foe);
      foe.up = up;
      const me = fighterIn(battle, 'me');
      const beats = doByHand(battle, me, { key: 'action/spell/ice-knife/1', targets: ['foe'] }, rolls([15, 20])) ?? [];
      return beats.flatMap((beat) => (beat.is === 'save' ? [beat.who] : []));
    };
    expect([askedOf(30), askedOf(5)]).toEqual([['foe'], ['foe', 'foe2']]);
  });

  it('bursts out of what dies on those about it as high as it reaches', () => {
    const mephit = dummy({
      hp: 5,
      traits: [
        {
          name: 'Death Burst',
          text: '',
          does: 'deathBurst',
          save: 'dex',
          dc: 10,
          fail: { damage: [{ dice: '2d4', type: 'fire' }] },
          area: { shape: 'emanation', size: 5 },
        },
      ],
    });
    const caught = (mine: number, its: number) => {
      const { battle, me, foe } = fight(its, mephit);
      holdUp(me);
      holdUp(foe);
      me.up = mine || undefined;
      const beats = hurt(battle, foe, [{ type: 'cold', amount: 5 }], { name: 'frost' }, rolls());
      return beats.find((beat) => beat.is === 'use')?.targets;
    };
    expect([caught(5, 0), caught(10, 0), caught(0, 10), caught(20, 15)]).toEqual([['me'], [], [], ['me']]);
  });

  it('burns with an aura those about it as high as it reaches', () => {
    const aura = dummy({
      hp: 200,
      traits: [{ name: 'Fire Aura', text: '', does: 'aura', fail: { damage: [{ dice: '1d10', type: 'fire' }] } }],
    });
    const dealt = (up: number) => {
      const { battle, foe } = fight(0, aura);
      const me = fighterIn(battle, 'me');
      holdUp(me);
      me.up = up;
      return dealtTo(endTurn(battle, foe, rolls()), 'me');
    };
    expect([dealt(5), dealt(10)]).toEqual([{ fire: 6 }, {}]);
  });

  it('asks nothing of one higher up than a moonbeam stands, and of one under that', () => {
    const { battle, me, foe } = fight(40, {}, 'moonbeam');
    holdUp(foe);
    doByHand(battle, me, { key: 'action/spell/moonbeam/2', at: foe.at }, rolls());
    const asked = (beats: readonly Beat[]) => beats.some((beat) => beat.is === 'save' && beat.who === 'foe');
    expect(asked(endTurn(battle, foe, rolls()))).toBe(false);
    foe.up = 35;
    expect(asked(endTurn(battle, foe, rolls()))).toBe(true);
  });
});

describe('how high a wall reaches', () => {
  it('burns no one up off the ground as high as a wall of fire stands, and one under that', () => {
    const battle = battleOf([
      ['me', caster('5.2.1', 'wall-of-fire'), 2, 2],
      ['foe', dummy({ hp: 200 }), 10, 12],
    ]);
    const me = fighterIn(battle, 'me');
    const foe = fighterIn(battle, 'foe');
    holdUp(foe);
    foe.up = 20;
    const use = usesOf(battle, me, 'action').find(
      (one) => one.cast?.spell.id === 'wall-of-fire' && one.cast.way === 'straight'
    );
    perform(battle, me, use!, { wall: { points: [5 * 20 + 8, 15 * 20 + 8], side: 'left' } }, rolls());
    expect(dealtTo(endTurn(battle, foe, rolls()), 'foe')).toEqual({});
    foe.up = 15;
    expect(dealtTo(endTurn(battle, foe, rolls()), 'foe')).toEqual({ fire: 25 });
  });
});

describe('falling', () => {
  it('drops one nothing holds up, harmed by a die for each ten feet of it and lying prone', () => {
    const { battle, foe } = fight(30);
    const beats = letFall(battle, rolls([2, 6], [3, 6], [4, 6]));
    expect(seen(beats)).toEqual([{ is: 'fall', who: 'foe', feet: 30 }]);
    expect([dealtTo(beats, 'foe'), foe.up, hasCondition(foe, 'prone')]).toEqual([{ bludgeoning: 9 }, undefined, true]);
    expect(beats.find((beat) => beat.is === 'hurt')).toMatchObject({ name: 'falling' });
  });

  it('harms by twenty dice at most, and not at all for a fall of five feet', () => {
    const far = fight(400);
    expect(
      dealtTo(letFall(far.battle, rolls(...Array.from({ length: 30 }, () => [1, 6] as [number, number]))), 'foe')
    ).toEqual({ bludgeoning: 20 });
    const near = fight(5);
    const beats = letFall(near.battle, rolls());
    expect([seen(beats), dealtTo(beats, 'foe'), hasCondition(near.foe, 'prone')]).toEqual([
      [{ is: 'fall', who: 'foe', feet: 5 }],
      {},
      false,
    ]);
  });

  it('does not lay prone one the fall harms not at all', () => {
    const { battle, foe } = fight(30, { immune: ['bludgeoning'] });
    letFall(battle, rolls());
    expect([foe.up, hasCondition(foe, 'prone')]).toEqual([undefined, false]);
  });

  it('keeps up one something holds up there, and one that flies and may move', () => {
    const held = fight(30);
    holdUp(held.foe);
    expect(letFall(held.battle, rolls())).toEqual([]);
    const flier = fight(30, { speed: { walk: 30, fly: 60 } });
    expect([letFall(flier.battle, rolls()), flier.foe.up]).toEqual([[], 30]);
  });

  it('drops one that flies where it lies prone or may not move, unless it hovers', () => {
    const prone = fight(30, { speed: { walk: 30, fly: 60 } });
    prone.foe.effects.push({ name: 'prone', from: 'foe', condition: 'prone' });
    expect(seen(letFall(prone.battle, rolls()))).toEqual([{ is: 'fall', who: 'foe', feet: 30 }]);
    const held = fight(30, { speed: { walk: 30, fly: 60 } });
    held.foe.effects.push({ name: 'web', from: 'me', condition: 'restrained' });
    expect(seen(letFall(held.battle, rolls()))).toEqual([{ is: 'fall', who: 'foe', feet: 30 }]);
    const hovering = fight(30, { speed: { walk: 30, fly: 60, hover: true } });
    hovering.foe.effects.push({ name: 'prone', from: 'foe', condition: 'prone' });
    expect(letFall(hovering.battle, rolls())).toEqual([]);
  });

  it('drops one that flies as it is incapacitated by the newer rules, unless it hovers', () => {
    for (const condition of ['incapacitated', 'stunned'] as const) {
      const dazed = fight(30, { speed: { walk: 30, fly: 60 } });
      dazed.foe.effects.push({ name: 'test', from: 'me', condition });
      expect(seen(letFall(dazed.battle, rolls()))).toEqual([{ is: 'fall', who: 'foe', feet: 30 }]);
    }
    const hovering = fight(30, { speed: { walk: 30, fly: 60, hover: true } });
    hovering.foe.effects.push({ name: 'test', from: 'me', condition: 'stunned' });
    expect(letFall(hovering.battle, rolls())).toEqual([]);
  });

  it('drops one that flies by the older rules where it cannot move, and not where it only cannot act', () => {
    for (const [condition, falls] of [
      ['incapacitated', false],
      ['stunned', true],
      ['prone', true],
    ] as const) {
      const { battle, foe } = fight(30, { speed: { walk: 30, fly: 60 } });
      battle.edition = '5.1';
      foe.effects.push({ name: 'test', from: 'me', condition });
      expect([condition, seen(letFall(battle, rolls())).length > 0]).toEqual([condition, falls]);
    }
  });

  it('keeps up one that magic has fly by the older rules, whatever befalls it, and lets it fall by the newer', () => {
    for (const [edition, falls] of [
      ['5.1', false],
      ['5.2.1', true],
    ] as const) {
      const { battle, foe } = fight(30);
      battle.edition = edition;
      foe.effects.push({ name: 'fly', from: 'me', level: 3, boon: { fly: 60 } });
      foe.effects.push({ name: 'test', from: 'me', condition: 'prone' });
      expect([edition, seen(letFall(battle, rolls())).length > 0]).toEqual([edition, falls]);
    }
  });

  it('drops one on wings of its own by the older rules, though some other magic is on it', () => {
    const { battle, foe } = fight(30, { speed: { walk: 30, fly: 60 } });
    battle.edition = '5.1';
    foe.effects.push({ name: 'bless', from: 'me', level: 1 }, { name: 'test', from: 'me', condition: 'prone' });
    expect(seen(letFall(battle, rolls()))).toHaveLength(1);
  });

  it('counts as magic by the older rules what a magic item does, and not the wings of a sorcerer', () => {
    for (const [name, falls] of [
      ['winged-boots', false],
      ['Dragon Wings', true],
    ] as const) {
      const { battle, foe } = fight(30);
      battle.edition = '5.1';
      foe.effects.push({ name, from: 'foe', boon: { fly: 60 } }, { name: 'test', from: 'me', condition: 'prone' });
      expect([name, seen(letFall(battle, rolls())).length > 0]).toEqual([name, falls]);
    }
  });

  it('drops the dead unharmed, though they hovered, and leaves those out of the fight where they went', () => {
    const dead = fight(30, { speed: { walk: 30, fly: 60, hover: true } });
    dead.foe.dead = true;
    const draw = vi.fn(rolls());
    expect(letFall(dead.battle, draw)).toEqual([{ is: 'fall', who: 'foe', feet: 30 }]);
    expect(draw).not.toHaveBeenCalled();
    const gone = fight(30);
    gone.foe.gone = true;
    expect([letFall(gone.battle, rolls()), gone.foe.up]).toEqual([[], 30]);
  });
});

describe('coming down on a wall a spell raised', () => {
  /** A foe held up twenty feet over the middle of a wall ten feet high, two panels long, beside its caster. */
  function overWall(foe: Partial<Creature> = {}, spell = 'wall-of-force') {
    const met = fight(0, foe, spell);
    const { battle, me } = met;
    met.foe.at = 7 * 20 + 9;
    const use = usesOf(battle, me, 'action').find(({ cast }) => cast?.way === 'panels' || cast?.way === 'thick')!;
    perform(battle, me, use, { wall: { points: [5 * 20 + 7, 8 * 20 + 7] } }, rolls());
    met.foe.at = 6 * 20 + 7;
    met.foe.up = 20;
    holdUp(met.foe);
    return met;
  }

  it('puts whoever nothing holds up any more off beside it, harmed as by any fall', () => {
    const { battle, foe } = overWall();
    expect(letFall(battle, rolls())).toEqual([]);
    expect(foe.at).toBe(6 * 20 + 7);
    foe.effects = [];
    const beats = letFall(battle, rolls([3, 6], [4, 6]));
    expect(beats).toContainEqual({ is: 'walk', who: 'foe', way: [6 * 20 + 7, foe.at], feet: 0, how: 'out' });
    expect([Math.abs((foe.at % 20) - 7), foe.up, foe.hp]).toEqual([1, undefined, 193]);
  });

  it('puts off whoever was set down in it as well, and of those that go through walls whom force alone shuts out', () => {
    const ghostly: Partial<Creature> = { traits: [{ name: 'Incorporeal Movement', text: '', does: 'incorporeal' }] };
    const off = ([over, spell]: readonly [Partial<Creature>, string]): number => {
      const { battle, foe } = overWall(over, spell);
      foe.effects = [];
      foe.up = undefined;
      letFall(battle, rolls());
      return Math.abs((foe.at % 20) - 7);
    };
    const met = [
      [{}, 'wall-of-force'],
      [{}, 'wall-of-stone'],
      [ghostly, 'wall-of-force'],
      [ghostly, 'wall-of-stone'],
    ] as const;
    expect(met.map(off)).toEqual([1, 1, 1, 0]);
  });
});

describe('when one falls', () => {
  it('drops one as what held it up runs out with the turn of the one who did', () => {
    const { battle, me, foe } = fight(30);
    foe.effects.push({ name: 'telekinesis', from: 'me', holdsUp: true, until: 'sourceEnd' });
    expect(seen(endTurn(battle, me, rolls()))).toEqual([{ is: 'fall', who: 'foe', feet: 30 }]);
  });

  it('drops one nothing holds up once something is done', () => {
    const { battle, me } = fight(5);
    const beats = doByHand(battle, me, { key: 'action/blow/Club', targets: ['foe'] }, rolls([1, 20])) ?? [];
    expect(seen(beats)).toEqual([{ is: 'fall', who: 'foe', feet: 5 }]);
  });

  it('keeps how high one is held up with the fight, and sets it down as the fight ends', () => {
    const { foe } = fight(30);
    expect(keptOf(foe).up).toBe(30);
    clearAfterFight([foe]);
    expect(foe.up).toBeUndefined();
  });
});

describe('one up in the air over what nobody comes to rest on', () => {
  const WALL = GROUND.solid | GROUND.opaque;
  /** Has a block ten feet high stand where the foe is. */
  const over = (up: number, foe: Partial<Creature> = {}) => {
    const at = fight(up, foe);
    const { battle } = at;
    battle.ground.cells[at.foe.at] = WALL;
    battle.ground = { ...battle.ground, blocks: [{ high: 10, marks: new Map([[at.foe.at, WALL]]) }] };
    return at;
  };

  it('comes down beside it as it falls', () => {
    const { battle, foe } = over(30);
    const was = foe.at;
    expect(seen(letFall(battle, rolls()))).toContainEqual({ is: 'fall', who: 'foe', feet: 30 });
    expect([foe.at === was, foe.up]).toEqual([false, undefined]);
    expect(battle.ground.cells[foe.at]).toBe(0);
  });

  it('comes down beside it unhurt as the fight is over, as everybody up there comes down', () => {
    const { battle, me, foe } = over(30, { speed: { walk: 30, fly: 30 } });
    me.up = 20;
    const was = foe.at;
    expect(seen(landAll(battle))).toEqual([]);
    expect([me.up, foe.up, foe.at === was, foe.hp]).toEqual([undefined, undefined, false, 200]);
  });
});

describe('one held by another up in the air', () => {
  const held = (by: Partial<Creature>) => {
    const { battle, me, foe } = fight(20);
    Object.assign(me, { creature: { ...me.creature, ...by }, up: 20 });
    foe.effects.push({ name: 'Grapple', from: 'me', condition: 'grappled', escape: 13 });
    return { battle, me, foe };
  };

  it('is kept up there by one on the wing, and falls as that one does', () => {
    const { battle, me } = held({ speed: { walk: 30, fly: 30 } });
    expect(seen(letFall(battle, rolls()))).toEqual([]);
    me.effects.push({ name: 'x', from: 'foe', condition: 'stunned' });
    expect(
      seen(letFall(battle, rolls()))
        .map(({ who }) => who)
        .sort()
    ).toEqual(['foe', 'me']);
  });

  it('keeps nobody up where two that hold each other both have nothing under them', () => {
    const { battle, me } = held({});
    me.effects.push({ name: 'Grapple', from: 'foe', condition: 'grappled', escape: 13 });
    expect(
      seen(letFall(battle, rolls()))
        .map(({ who }) => who)
        .sort()
    ).toEqual(['foe', 'me']);
  });
});
