import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import type { Aim, Use } from '@axe/domain/rules5e/blows';
import { bestAim, takeStep, temperOf } from '@axe/domain/rules5e/choose';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { doByHand, handReach, handUsesOf, prospectsOf } from '@axe/domain/rules5e/hand';
import type { ConditionName, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { cellsOfStanding } from '@axe/domain/rules5e/standing-spells';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const COLS = 40;

/** The dice by which a dismissal takes hold: an attack that hits by the older rules, and a save failed by both. */
const DISMISSED: Readonly<Record<RulesEdition, readonly (readonly [number, number])[]>> = {
  '5.1': [
    [15, 20],
    [2, 20],
  ],
  '5.2.1': [[2, 20]],
};

/** A caster of some spells with a foe beside it and a friend on its other side, on wide open ground. */
function fight(edition: RulesEdition, spells: Readonly<Record<string, number>>, foe: Partial<Creature> = {}): Battle {
  return battleOf(
    [
      ['a', casterOf(spells, { hp: 100 }), 10, 10],
      ['foe', dummy({ hp: 100, ...foe }), 11, 10],
      ['b', dummy({ hp: 100 }), 9, 10],
    ],
    { edition, ground: openGround(COLS, 20) }
  );
}

/** What a fighter casts of a spell. */
function castOf(battle: Battle, who: Fighter, spell: string): Use {
  const found = usesOf(battle, who, 'action').find(({ cast, standing }) => cast?.spell.id === spell && !standing);
  if (!found) throw new Error(`no ${spell}`);
  return found;
}

/** Has the first of a fight cast a spell, with a fresh turn after it. */
function lay(battle: Battle, spell: string): Beat[] {
  const who = fighterIn(battle, 'a');
  const beats = perform(battle, who, castOf(battle, who, spell), { targets: ['a'] }, rolls());
  who.spent = freshTurn();
  return beats;
}

/** What the first of a fight may do again by a spell it cast, by the way of it. */
function laterOf(battle: Battle, way: string): Use | undefined {
  return usesOf(battle, fighterIn(battle, 'a'), 'action').find(
    ({ cast, standing }) => standing !== undefined && cast?.way === way
  );
}

/** Whether one struck at another with a blow rolled two dice for it and took the lower. */
function strikesBadly(battle: Battle, who: string, target: string): boolean {
  const one = fighterIn(battle, who);
  one.spent = freshTurn();
  const blow = usesOf(battle, one, 'action').find(({ action }) => action.name === 'Club')!;
  battle.turn = who;
  const beats = perform(battle, one, blow, { targets: [target] }, rolls());
  return beats.some((beat) => beat.is === 'attack' && beat.roll.mode === 'disadvantage');
}

/** Lays a condition on one by another. */
function under(battle: Battle, who: string, condition: ConditionName, from: string): void {
  fighterIn(battle, who).effects.push({ name: condition, from, condition });
}

describe.each(EDITIONS)('a spell that dispels evil and good, by the rules of %s', (edition) => {
  const SPELL = { 'dispel-evil-and-good': 5 };

  it('foils the blows of those from beyond, and of nobody else', () => {
    const kinds = ['celestial', 'elemental', 'fey', 'fiend', 'undead', 'aberration', 'humanoid'] as const;
    const foiled = kinds.filter((type) => {
      const battle = fight(edition, SPELL, { type });
      lay(battle, 'dispel-evil-and-good');
      return strikesBadly(battle, 'foe', 'a');
    });
    expect(foiled).toEqual(['celestial', 'elemental', 'fey', 'fiend', 'undead']);
  });

  it('foils no blow at anybody but its caster', () => {
    const battle = fight(edition, SPELL, { type: 'fiend' });
    fighterIn(battle, 'foe').at -= 1 + COLS;
    lay(battle, 'dispel-evil-and-good');
    expect(strikesBadly(battle, 'foe', 'b')).toBe(false);
  });

  it('frees one its caster touches of what such a creature charms or frightens it by, and ends', () => {
    const battle = fight(edition, SPELL, { type: 'fey' });
    lay(battle, 'dispel-evil-and-good');
    under(battle, 'b', 'charmed', 'foe');
    under(battle, 'b', 'frightened', 'a');
    const beats = perform(battle, fighterIn(battle, 'a'), laterOf(battle, 'release')!, { targets: ['b'] }, rolls());
    expect(beats).toContainEqual({ is: 'condition', who: 'b', name: 'charmed', condition: 'charmed', on: false });
    expect([
      hasCondition(fighterIn(battle, 'b'), 'charmed'),
      hasCondition(fighterIn(battle, 'b'), 'frightened'),
    ]).toEqual([false, true]);
    expect([battle.standing, fighterIn(battle, 'a').holding, fighterIn(battle, 'a').effects]).toEqual([
      [],
      undefined,
      [],
    ]);
  });

  it('sends one of those home that fails a save of charisma, and ends whether it does or not', () => {
    const sent = [0, 10].map((cha) => {
      const battle = fight(edition, SPELL, { type: 'fiend', saves: [0, 0, 0, 0, 0, cha + 1] });
      lay(battle, 'dispel-evil-and-good');
      const draw = rolls(...DISMISSED[edition]);
      perform(battle, fighterIn(battle, 'a'), laterOf(battle, 'dismiss')!, { targets: ['foe'] }, draw);
      return [fighterIn(battle, 'foe').gone === true, battle.standing.length];
    });
    expect(sent).toEqual([
      [true, 0],
      [false, 0],
    ]);
  });

  it('is turned on none but those from beyond as it sends one home', () => {
    const reached = (['fiend', 'humanoid'] as const).map((type) => {
      const battle = fight(edition, SPELL, { type });
      lay(battle, 'dispel-evil-and-good');
      const who = fighterIn(battle, 'a');
      const key = handUsesOf(battle, who).find(({ way }) => way === 'dismiss')!.key;
      return prospectsOf(battle, who, key, handReach(battle, who)).map(({ who: one }) => one);
    });
    expect(reached).toEqual([['foe'], []]);
  });

  it('is turned by hand on a friend to free it, and on no foe', () => {
    const battle = fight(edition, SPELL, { type: 'fey' });
    lay(battle, 'dispel-evil-and-good');
    under(battle, 'b', 'frightened', 'foe');
    const who = fighterIn(battle, 'a');
    const { key, asks } = handUsesOf(battle, who).find(({ way }) => way === 'release')!;
    expect(asks).toBe('ally');
    expect(doByHand(battle, who, { key, targets: ['foe'] }, rolls())).toBeNull();
    expect(doByHand(battle, who, { key, targets: ['b'] }, rolls())).not.toBeNull();
    expect(hasCondition(fighterIn(battle, 'b'), 'frightened')).toBe(false);
  });

  it('is cast by one left to itself against those from beyond, who then sends one home, and against nobody else', () => {
    const cast = (['fiend', 'humanoid'] as const).map((type) => {
      const battle = fight(edition, SPELL, { type, hp: 200 });
      const who = fighterIn(battle, 'a');
      const { worth } = bestAim(battle, who, castOf(battle, who, 'dispel-evil-and-good'), temperOf(who));
      return worth > 0;
    });
    expect(cast).toEqual([true, false]);
    const battle = fight(edition, SPELL, { type: 'fiend', hp: 200 });
    lay(battle, 'dispel-evil-and-good');
    const beats = takeStep(battle, fighterIn(battle, 'a'), rolls(...DISMISSED[edition])) ?? [];
    expect(beats).toContainEqual({ is: 'gone', who: 'foe' });
  });

  it('has one left to itself free a friend of what turned it against its own side', () => {
    const battle = fight(edition, SPELL, { type: 'fey', scores: [10, 10, 10, 10, 10, 30], saves: [0, 0, 0, 0, 0, 20] });
    lay(battle, 'dispel-evil-and-good');
    under(battle, 'b', 'charmed', 'foe');
    const who = fighterIn(battle, 'a');
    const { worth, aim } = bestAim(battle, who, laterOf(battle, 'release')!, temperOf(who));
    expect([worth > 0, aim.targets]).toEqual([true, ['b']]);
    under(battle, 'b', 'frightened', 'a');
    fighterIn(battle, 'b').effects = fighterIn(battle, 'b').effects.filter(({ from }) => from !== 'foe');
    expect(bestAim(battle, who, laterOf(battle, 'release')!, temperOf(who)).worth).toBe(0);
  });
});

/**
 * A globe about the first of a fight and the friend beside it, with a caster of the other side and a friend far off
 * outside.
 */
function globed(edition: RulesEdition, slot = 6): Battle {
  const spells = { 'globe-of-invulnerability': 6, fireball: 3, 'chain-lightning': 6, 'cure-wounds': 1, web: 2 };
  const battle = battleOf(
    [
      ['a', casterOf(spells, { hp: 200, senses: { darkvision: 60 } }), 10, 10],
      ['b', dummy({ hp: 200 }), 11, 10],
      ['foe', casterOf(spells, { hp: 200 }), 20, 10],
      ['out', dummy({ hp: 200 }), 14, 10],
      ['mate', casterOf(spells, { hp: 200 }), 13, 13],
    ],
    { edition, ground: openGround(COLS, 20) }
  );
  const who = fighterIn(battle, 'a');
  const use = usesOf(battle, who, 'action').find(
    ({ cast }) => cast?.spell.id === 'globe-of-invulnerability' && cast.level === slot
  )!;
  perform(battle, who, use, {}, rolls());
  who.spent = freshTurn();
  return battle;
}

/** What somebody casts of a spell at a level. */
function castAt(battle: Battle, who: string, spell: string, level: number, aim: Aim): Beat[] {
  const one = fighterIn(battle, who);
  one.spent = freshTurn();
  const use = usesOf(battle, one, 'action').find(({ cast }) => cast?.spell.id === spell && cast.level === level)!;
  return perform(battle, one, use, aim, rolls());
}

describe.each(EDITIONS)('a globe of invulnerability, by the rules of %s', (edition) => {
  const middle = 10 * COLS + 12;

  it('keeps the spells cast from outside off those in it, and not off those out of it in the same blast', () => {
    const battle = globed(edition);
    const beats = castAt(battle, 'foe', 'fireball', 3, { at: middle });
    const harmed = ['a', 'b', 'out'].map((id) => Object.keys(dealtTo(beats, id)).length > 0);
    expect(harmed).toEqual([false, false, true]);
  });

  it('keeps off a spell by the level it is of by the older rules, and by the level it is cast at by the newer', () => {
    const levels = [5, 6].map((level) => {
      const beats = castAt(globed(edition), 'foe', 'fireball', level, { at: middle });
      return Object.keys(dealtTo(beats, 'b')).length > 0;
    });
    expect(levels).toEqual([false, edition === '5.2.1']);
  });

  it('keeps off the spells of a level more for each level of slot above its own', () => {
    const harmed = [6, 7].map((slot) => {
      const beats = castAt(globed(edition, slot), 'foe', 'chain-lightning', 6, { targets: ['b'] });
      return Object.keys(dealtTo(beats, 'b')).length > 0;
    });
    expect(harmed).toEqual([true, false]);
  });

  it('does nothing to a spell cast from within it', () => {
    const beats = castAt(globed(edition), 'a', 'fireball', 3, { at: middle });
    expect(['a', 'b', 'out'].map((id) => Object.keys(dealtTo(beats, id)).length > 0)).toEqual([true, true, true]);
  });

  it('keeps off what would do those in it good as well, which is told', () => {
    const battle = globed(edition);
    fighterIn(battle, 'b').hp = 10;
    fighterIn(battle, 'mate').at = 10 * COLS + 13;
    fighterIn(battle, 'b').at = 10 * COLS + 12;
    const beats = castAt(battle, 'mate', 'cure-wounds', 1, { targets: ['b'] });
    expect(beats).toContainEqual({ is: 'unmoved', who: 'b', name: 'cure-wounds' });
    expect(fighterIn(battle, 'b').hp).toBe(10);
  });

  it('lies where it was cast as its caster goes, and leaves a hole in what is laid over it from outside', () => {
    const battle = globed(edition);
    fighterIn(battle, 'a').at = 2 * COLS + 30;
    castAt(battle, 'foe', 'web', 2, { at: 9 * COLS + 12 });
    const web = cellsOfStanding(
      battle,
      battle.standing.find(({ spell }) => spell === 'web')!
    );
    const row = [11, 12, 13, 14].map((col) => web.has(10 * COLS + col));
    expect(row).toEqual([false, false, true, true]);
  });

  it('is cast by one left to itself against those who cast from afar, and against nobody else', () => {
    const worth = [casterOf({ fireball: 3 }, { hp: 100 }), dummy({ hp: 100 })].map((creature) => {
      const battle = battleOf(
        [
          ['a', casterOf({ 'globe-of-invulnerability': 6 }, { hp: 100 }), 10, 10],
          ['foe', creature, 20, 10],
        ],
        { edition, ground: openGround(COLS, 20) }
      );
      const who = fighterIn(battle, 'a');
      return bestAim(battle, who, castOf(battle, who, 'globe-of-invulnerability'), temperOf(who)).worth > 0;
    });
    expect(worth).toEqual([true, false]);
  });

  it('has one left to itself throw no spell it keeps off at those in it', () => {
    const battle = globed(edition);
    fighterIn(battle, 'out').dead = true;
    fighterIn(battle, 'mate').dead = true;
    const foe = fighterIn(battle, 'foe');
    const worth = usesOf(battle, foe, 'action')
      .filter(({ cast }) => cast?.spell.id === 'fireball' && cast.level === 3)
      .map((use) => bestAim(battle, foe, use, temperOf(foe)).worth);
    expect(worth.every((one) => one <= 0)).toBe(true);
  });
});
