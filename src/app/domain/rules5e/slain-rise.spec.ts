import { type Battle, type Beat, type Fighter, fighterFrom } from '@axe/domain/rules5e/battle';
import { feetBetween, openGround } from '@axe/domain/rules5e/battle-ground';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { die, heal } from '@axe/domain/rules5e/harm';
import { raiseUp } from '@axe/domain/rules5e/raising';
import { remainsAbout } from '@axe/domain/rules5e/remains';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { bury, layToRest } from '@axe/domain/rules5e/slain-rise';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const COLS = 30;
const cell = (col: number, row: number): number => row * COLS + col;
/** The rounds of an hour and of a day. */
const HOUR = 600;
const DAY = 24 * HOUR;

/** One of the folk with so many hit points, of an alignment. */
const folk = (hp: number, over: Partial<Creature> = {}): Creature =>
  dummy({ hp, type: 'humanoid', alignment: 'neutral', saves: [0, 0, -20, 0, 0, 0], ...over });

interface Met {
  edition: RulesEdition;
  slayer?: Creature;
  slain?: Creature;
}

/** Somebody who kills, by one of the folk who falls easily, and an old foe far off that keeps the fight going. */
function met({ edition, slayer, slain = folk(5) }: Met): Battle {
  const by = slayer ?? casterOf({ 'finger-of-death': 7 }, { hp: 200 });
  return battleOf(
    [
      ['a', by, 5, 5],
      ['foe-slain', slain, 6, 5],
      ['foe-far', dummy({ hp: 400 }), 28, 18],
    ],
    { edition, ground: openGround(COLS, 20) }
  );
}

/** Has the caster point its finger at one of them. */
function point(battle: Battle, at = 'foe-slain'): Beat[] {
  const caster = fighterIn(battle, 'a');
  const use = handUsesOf(battle, caster).find(({ name, isReady }) => isReady && name === 'finger-of-death')!;
  return doByHand(battle, caster, { key: use.key, targets: [at] }, rolls()) ?? [];
}

const cameIn = (beats: readonly Beat[]) => beats.filter((beat) => beat.is === 'summon');
const risenIn = (battle: Battle): Fighter[] => battle.fighters.filter(({ called, dead }) => called && !dead);
const monster = (edition: RulesEdition, id: string): Creature => rulesShelf(edition).monster(id);

/** Has a monster do what it kills by to one, which fails whatever save it is asked. */
function drain(battle: Battle, at = 'foe-slain'): Beat[] {
  const slayer = fighterIn(battle, 'a');
  slayer.spent = { ...slayer.spent, action: false };
  const isKiller = ({ action }: { action: object }): boolean => JSON.stringify(action).includes('slainRise');
  const use = usesOf(battle, slayer, 'action').find(isKiller)!;
  return perform(battle, slayer, use, { targets: [at] }, rolls([20, 20], [1, 20]));
}

/** Has the next turn of the one who killed begin. */
const nextTurn = (battle: Battle): Beat[] => beginTurn(battle, fighterIn(battle, 'a'), rolls());

describe.each(['5.1', '5.2.1'] as const)('one of the folk killed by a finger of death, by %s', (edition) => {
  it('rises where it lies as the next turn of whoever pointed it begins, a zombie under that one for good', () => {
    const battle = met({ edition });
    expect(cameIn(point(battle))).toEqual([]);
    expect(remainsAbout(battle).map(({ id }) => id)).toEqual(['foe-slain']);
    expect(cameIn(beginTurn(battle, fighterIn(battle, 'foe-far'), rolls()))).toEqual([]);
    const [beat, ...more] = cameIn(nextTurn(battle));
    expect(more).toEqual([]);
    expect(beat).toMatchObject({
      who: 'a',
      called: { id: 'zombie' },
      wakes: true,
      rises: { from: 'foe-slain', as: 'body' },
    });
    const [zombie] = risenIn(battle);
    expect(zombie).toMatchObject({ side: 'party', calledBy: 'a', at: cell(6, 5), effects: [] });
    expect(remainsAbout(battle)).toEqual([]);
    expect(cameIn(nextTurn(battle))).toEqual([]);
    expect(wearBetweenFights(battle, 30 * DAY, rolls())).not.toContainEqual({ is: 'vanish', who: zombie.id });
  });

  it('understands yet, risen, what it spoke in life, as much of that as its book lets it', () => {
    const tonguesOf = (tongues: string[]): readonly string[] | undefined => {
      const battle = met({ edition, slain: folk(5, { tongues }) });
      point(battle);
      expect(remainsAbout(battle)[0].tongues).toEqual(tongues.length > 0 ? tongues : undefined);
      nextTurn(battle);
      const [{ creature, called }] = risenIn(battle);
      expect(battle.bestiary?.of(called!)?.tongues).toEqual(creature.tongues);
      return creature.tongues;
    };
    expect(tonguesOf(['common', 'elvish'])).toEqual(['common', 'elvish']);
    expect(tonguesOf(['orc'])).toEqual(edition === '5.1' ? ['orc'] : ['common', 'orc']);
    expect(tonguesOf(['orc', 'giant'])).toEqual(edition === '5.1' ? ['orc', 'giant'] : ['common', 'orc']);
    expect(tonguesOf([])).toEqual(['common']);
  });

  it('rises too where it made the save and died of half the harm', () => {
    const battle = met({ edition, slain: folk(5, { saves: [0, 0, 40, 0, 0, 0] }) });
    point(battle);
    expect(fighterIn(battle, 'foe-slain').dead).toBe(true);
    expect(cameIn(nextTurn(battle))).toHaveLength(1);
  });

  it('does not where it lives, is of no folk, or is kept from rising', () => {
    const lives = met({ edition, slain: folk(400) });
    point(lives);
    expect([fighterIn(lives, 'foe-slain').waking, cameIn(nextTurn(lives))]).toEqual([undefined, []]);
    const beast = met({ edition, slain: folk(5, { type: 'beast' }) });
    point(beast);
    expect([fighterIn(beast, 'foe-slain').waking, cameIn(nextTurn(beast))]).toEqual([undefined, []]);
    const kept = met({ edition });
    point(kept);
    fighterIn(kept, 'foe-slain').effects = [{ name: 'gentle-repose', from: 'x', boon: { reposes: true } }];
    expect(cameIn(nextTurn(kept))).toEqual([]);
  });

  it('comes up beside where it lies, where somebody has come to stand on that', () => {
    const battle = met({ edition });
    point(battle);
    fighterIn(battle, 'foe-far').at = cell(6, 5);
    nextTurn(battle);
    const [zombie] = risenIn(battle);
    expect(zombie.at).not.toBe(cell(6, 5));
    expect(feetBetween(battle.ground.grid, zombie, { at: cell(6, 5), span: 1 })).toBe(5);
  });

  it('rises at once where the fight is over before that turn, but not with whoever pointed it dead', () => {
    const over = met({ edition });
    point(over);
    expect(cameIn(wearBetweenFights(over, 1, rolls()))).toHaveLength(1);
    const alone = met({ edition });
    point(alone);
    fighterIn(alone, 'a').dead = true;
    expect(cameIn(wearBetweenFights(alone, DAY, rolls()))).toEqual([]);
  });
});

/** A wight or a shadow by the older rules or the newer, beside one of the folk it is about to kill. */
const beside = (edition: RulesEdition, id: string, slain: Creature = folk(3, { ac: 1 })): Battle => {
  const battle = met({ edition, slayer: monster(edition, id), slain });
  drain(battle);
  return battle;
};

describe.each(['5.1', '5.2.1'] as const)('one of the folk killed by a wight, by %s', (edition) => {
  it('rises a day later as a zombie under it, unless it is alive again by then', () => {
    const battle = beside(edition, 'wight');
    expect(fighterIn(battle, 'foe-slain').dead).toBe(true);
    expect(cameIn(nextTurn(battle))).toEqual([]);
    expect(cameIn(wearBetweenFights(battle, DAY - 1, rolls()))).toEqual([]);
    expect(cameIn(wearBetweenFights(battle, 1, rolls()))).toHaveLength(1);
    expect(risenIn(battle)).toMatchObject([{ creature: { id: 'zombie' }, side: 'party', calledBy: 'a' }]);
    const mended = beside(edition, 'wight');
    const revivify = rulesShelf(edition).spellOf('revivify')!;
    raiseUp(mended, fighterIn(mended, 'a'), revivify, fighterIn(mended, 'foe-slain'), rolls());
    expect(cameIn(wearBetweenFights(mended, 2 * DAY, rolls()))).toEqual([]);
  });

  it('is under nobody where the wight is dead by then, or has twelve of them already', () => {
    const dead = beside(edition, 'wight');
    fighterIn(dead, 'a').dead = true;
    const [loose] = cameIn(wearBetweenFights(dead, DAY, rolls()));
    expect(loose).toMatchObject({ who: 'foe-slain', wild: true });
    expect(risenIn(dead).map(({ side, calledBy }) => [side, calledBy])).toEqual([['foes', undefined]]);

    const led = (count: number) => {
      const battle = beside(edition, 'wight');
      const zombie = monster(edition, 'zombie');
      for (let nth = 0; nth < count; nth++) {
        const one = fighterFrom(`z${nth}`, 'party', zombie, cell(nth, 0), 1);
        battle.fighters.push(Object.assign(one, { calledBy: 'a', called: { id: 'zombie' } }));
      }
      return cameIn(wearBetweenFights(battle, DAY, rolls())).map(({ wild }) => wild === true);
    };
    expect([led(11), led(12)]).toEqual([[false], [true]]);
  });
});

describe('one of the folk killed by a shadow', () => {
  const hours = (edition: RulesEdition, alignment: string): number | undefined => {
    const battle = beside(edition, 'shadow', folk(3, { ac: 1, alignment }));
    return fighterIn(battle, 'foe-slain').waking?.after;
  };

  it('rises as another of them under nobody, some hours later, by the older rules none that is evil', () => {
    const battle = beside('5.2.1', 'shadow');
    const { after } = fighterIn(battle, 'foe-slain').waking!;
    expect([after % 3600, after >= 3600, after <= 4 * 3600]).toEqual([0, true, true]);
    const [shade] = cameIn(wearBetweenFights(battle, after / 6, rolls()));
    expect(shade).toMatchObject({ called: { id: 'shadow' }, wild: true });
    expect([hours('5.2.1', 'chaotic evil'), hours('5.1', 'neutral')].every((one) => one! >= 3600)).toBe(true);
    expect(hours('5.1', 'chaotic evil')).toBeUndefined();
  });
});

describe('one brought down but not killed outright', () => {
  it('rises where it dies of that without getting up, and not once somebody has mended it', () => {
    const down = (mends: boolean): Beat[] => {
      const battle = met({
        edition: '5.2.1',
        slain: folk(60),
        slayer: casterOf({ 'finger-of-death': 7 }, { hp: 200 }),
      });
      const slain = fighterIn(battle, 'foe-slain');
      slain.side = 'party';
      slain.hp = 60;
      fighterIn(battle, 'a').side = 'foes';
      point(battle);
      expect([slain.hp, slain.dead === true]).toEqual([0, false]);
      if (mends) {
        heal(battle, slain, 1, 'x', 'x');
        slain.hp = 0;
      }
      die(battle, slain, rolls());
      return cameIn(nextTurn(battle));
    };
    expect([down(false).length, down(true).length]).toEqual([1, 0]);
  });
});

describe('one of the folk killed by the bite of a vampire', () => {
  const HOUR_S = 3600;
  /** A vampire with its teeth in somebody it holds, who has so many hit points left. */
  const bitten = (edition: RulesEdition, slain: Creature): Battle => {
    const battle = met({ edition, slayer: monster(edition, 'vampire'), slain });
    const held: Fighter = fighterIn(battle, 'foe-slain');
    held.side = 'party';
    fighterIn(battle, 'a').side = 'foes';
    held.effects.push(
      { name: 'x', from: 'a', condition: 'grappled' },
      { name: 'x', from: 'a', condition: 'restrained' }
    );
    drain(battle);
    return battle;
  };

  it.each(['5.1', '5.2.1'] as const)('rises only once it is buried, as night falls after that (%s)', (edition) => {
    const battle = bitten(edition, folk(4, { ac: 1, saves: [0, 0, -20, 0, 0, 0] }));
    const slain = fighterIn(battle, 'foe-slain');
    if (!slain.dead) die(battle, slain, rolls());
    expect(slain.waking).toMatchObject({ as: 'vampire-spawn', by: 'a', isUnburied: true });
    expect(cameIn(nextTurn(battle))).toEqual([]);
    const unburied = { ...slain.waking! };
    expect(cameIn(wearBetweenFights(battle, 9 * DAY, rolls()))).toEqual([]);
    expect(slain.waking).toEqual(unburied);
    slain.waking = bury(slain.waking!, 9 * HOUR_S);
    expect(slain.waking).toMatchObject({ after: 9 * HOUR_S });
    expect(cameIn(wearBetweenFights(battle, 9 * HOUR - 1, rolls()))).toEqual([]);
    expect(cameIn(wearBetweenFights(battle, 1, rolls()))).toMatchObject([
      { called: { id: 'vampire-spawn' }, who: 'a' },
    ]);
    expect(risenIn(battle)).toMatchObject([{ side: 'foes', calledBy: 'a' }]);
  });

  it('is by the older rules one the bite kills outright alone, and by the newer one it brings down', () => {
    const wakes = (edition: RulesEdition): boolean => {
      const battle = bitten(edition, folk(200, { ac: 1 }));
      const slain = fighterIn(battle, 'foe-slain');
      expect([slain.dead === true, slain.hp > 0]).toEqual([false, true]);
      slain.hp = 3;
      drain(battle);
      expect([slain.dead === true, slain.hp]).toEqual([false, 0]);
      return slain.waking !== undefined;
    };
    expect([wakes('5.1'), wakes('5.2.1')]).toEqual([false, true]);
  });

  it('waits for the sun to set the next time, wherever in the day it is buried', () => {
    const waking = { as: 'x', by: 'a', name: 'Bite', after: 0, isUnburied: true } as const;
    const hours = [0, 17, 18, 23, 24 * 5 + 6].map((hour) => bury(waking, hour * HOUR_S).after / HOUR_S);
    expect(hours).toEqual([18, 1, 24, 19, 12]);
    expect(bury(waking, 0).isUnburied).toBeUndefined();
  });
});

describe('a naga that dies', () => {
  const slain = (edition: RulesEdition, id: string): { battle: Battle; naga: Fighter } => {
    const battle = met({
      edition,
      slayer: casterOf({ 'dispel-evil-and-good': 5 }, { hp: 200 }),
      slain: monster(edition, id),
    });
    const naga = fighterIn(battle, 'foe-slain');
    die(battle, naga, rolls([3, 6]));
    return { battle, naga };
  };
  const NAGAS = [
    ['5.1', 'guardian-naga'],
    ['5.1', 'spirit-naga'],
    ['5.2.1', 'guardian-naga'],
    ['5.2.1', 'spirit-naga'],
  ] as const;

  it.each(NAGAS)('comes back some days later with all its hit points, and again after that (%s %s)', (edition, id) => {
    const { battle, naga } = slain(edition, id);
    expect([naga.dead, naga.waking?.after]).toEqual([true, 3 * DAY * 6]);
    expect(cameIn(wearBetweenFights(battle, 3 * DAY - 1, rolls()))).toEqual([]);
    const [back, ...more] = cameIn(wearBetweenFights(battle, 1, rolls()));
    expect([back, more]).toMatchObject([{ called: { id }, itself: true, wild: true }, []]);
    const [anew] = risenIn(battle);
    expect([anew.creature.id, anew.side, anew.hp]).toEqual([id, 'foes', anew.maxHp]);
    die(battle, anew, rolls([1, 6]));
    expect([anew.dead, anew.waking?.after]).toEqual([true, DAY * 6]);
  });

  it('does not where somebody had called it up', () => {
    const battle = met({ edition: '5.1', slayer: casterOf({}), slain: monster('5.1', 'spirit-naga') });
    const naga = fighterIn(battle, 'foe-slain');
    Object.assign(naga, { called: { id: 'spirit-naga' }, calledBy: 'a' });
    die(battle, naga, rolls());
    expect(naga.waking).toBeUndefined();
  });

  it('is no body for anybody to have rise as one of the undead', () => {
    const { battle } = slain('5.1', 'spirit-naga');
    expect(remainsAbout(battle)).toMatchObject([{ id: 'foe-slain', of: 'itself' }]);
    const caster = casterOf({ 'animate-dead': 3 }, { hp: 200 });
    const by = Object.assign(fighterIn(battle, 'a'), { creature: caster });
    expect(handUsesOf(battle, by).some(({ name, isReady }) => isReady && name === 'animate-dead')).toBe(false);
  });

  it('is laid to rest by the one spell that does so, cast by what is left of it', () => {
    const rests = (edition: RulesEdition, id: string, col = 5): boolean => {
      const { battle, naga } = slain(edition, id);
      const caster = fighterIn(battle, 'a');
      caster.at = cell(col, 5);
      const use = handUsesOf(battle, caster).find(({ name }) => name === 'dispel-evil-and-good')!;
      const beats = doByHand(battle, caster, { key: use.key }, rolls()) ?? [];
      const told = beats.some((beat) => beat.is === 'laidToRest' && beat.who === naga.id);
      expect(told).toBe(naga.waking === undefined);
      return told;
    };
    expect(rests('5.2.1', 'guardian-naga')).toBe(true);
    expect(rests('5.2.1', 'guardian-naga', 3)).toBe(false);
    expect([rests('5.2.1', 'spirit-naga'), rests('5.1', 'guardian-naga')]).toEqual([false, false]);
  });

  it('is laid to rest as well where its piece was put away', () => {
    const { battle, naga } = slain('5.2.1', 'guardian-naga');
    const [left] = remainsAbout(battle);
    battle.fighters = battle.fighters.filter((one) => one !== naga);
    battle.remains = [left];
    expect(layToRest(battle, fighterIn(battle, 'a'), 'dispel-evil-and-good')).toMatchObject([{ who: 'foe-slain' }]);
    expect(battle.remains[0].waking).toBeUndefined();
  });
});
