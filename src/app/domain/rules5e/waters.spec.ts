import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { type BattleGround, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { missesSurely, modeOfBlow } from '@axe/domain/rules5e/battle-rolls';
import { areaOfSpell } from '@axe/domain/rules5e/blows';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { hasCondition, speedOf, stopHolding } from '@axe/domain/rules5e/conditions';
import { bentUseOf, doByHand, handUsesOf, mayBePutAt, takenBy, waterChoicesBehind } from '@axe/domain/rules5e/hand';
import { heal, hurt, takesAs } from '@axe/domain/rules5e/harm';
import { depthOfWater, IMMERSED } from '@axe/domain/rules5e/immersion';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { stepsOf, walk } from '@axe/domain/rules5e/walking';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const COLS = 40;
const cell = (col: number, row: number) => row * COLS + col;
const FAIL: [number, number] = [2, 20];
const MADE: [number, number] = [19, 20];

/** A board with water so deep over the cells of a box of it. */
function pool(deep: number, [left, top, right, bottom]: readonly number[], runs = false): BattleGround {
  const ground = openGround(COLS, 30);
  const waters = new Map<number, number>();
  for (let row = top; row <= bottom; row++) for (let col = left; col <= right; col++) waters.set(cell(col, row), deep);
  return { ...ground, waters, ...(runs ? { running: new Set(waters.keys()) } : {}) };
}

const ALL = [0, 0, COLS - 1, 29] as const;
const settle = (battle: Battle) => settleStanding(battle, rolls());
const monster = (edition: RulesEdition, id: string): Creature => rulesShelf(edition).monster(id);

function fight(ground: BattleGround, me: Creature, foe: Creature, edition: RulesEdition = '5.1', far = 1) {
  const battle = battleOf(
    [
      ['a', me, 10, 10],
      ['foe', foe, 10 + far, 10],
    ],
    { edition, ground }
  );
  battle.turn = 'a';
  settle(battle);
  return { battle, a: fighterIn(battle, 'a'), foe: fighterIn(battle, 'foe') };
}

describe('being under water', () => {
  it('halves fire for those under it, while they are', () => {
    const { battle, a } = fight(pool(5, [10, 10, 10, 10]), dummy(), dummy());
    expect([takesAs(a, 'fire', false), takesAs(fighterIn(battle, 'foe'), 'fire', false)]).toEqual([0.5, 1]);
    a.at = cell(9, 10);
    settle(battle);
    expect([takesAs(a, 'fire', false), a.effects]).toEqual([1, []]);
    const shallow = fight(pool(4, ALL), dummy(), dummy());
    expect(shallow.a.effects).toEqual([]);
  });

  it('costs one with no speed for swimming a foot more for each, and one that has one swims at that', () => {
    const { battle, a, foe } = fight(pool(10, ALL), dummy(), dummy({ speed: { walk: 10, swim: 40 } }));
    const cost = (one: Fighter) =>
      stepsOf(battle, one, { slow: new Set(), holes: new Set(), bodies: [] }).cost(one.at, one.at + 1);
    expect([cost(a), cost(foe), speedOf(battle, foe)]).toEqual([10, 5, 40]);
    const dry = fight(openGround(COLS, 30), dummy(), dummy({ speed: { walk: 10, swim: 40 } }));
    expect(speedOf(dry.battle, dry.foe)).toBe(10);
  });

  const blow = (name: string, type = 'slashing', to: AttackAction['to'] = 'melee'): AttackAction =>
    ({ kind: 'attack', to, name, text: '', bonus: 5, hit: { damage: [{ dice: '1d6', type }] } }) as AttackAction;
  const NEAR = { far: false, long: false };
  const FAR = { far: true, long: false };

  it('makes blows the worse but with the weapons each book lets through water, or by one that swims', () => {
    const mode = (edition: RulesEdition, action: AttackAction, over: Partial<Creature> = {}, range = NEAR) => {
      const { battle, a, foe } = fight(pool(10, ALL), dummy(over), dummy(), edition);
      return modeOfBlow(battle, a, foe, range, { action });
    };
    const swims = { speed: { walk: 30, swim: 30 } };
    expect(EDITIONS.map((edition) => mode(edition, blow('Longsword')))).toEqual(['disadvantage', 'disadvantage']);
    expect(EDITIONS.map((edition) => mode(edition, blow('Longsword'), swims))).toEqual(['plain', 'plain']);
    expect(EDITIONS.map((edition) => mode(edition, blow('Dagger', 'piercing')))).toEqual(['plain', 'plain']);
    expect(EDITIONS.map((edition) => mode(edition, blow('Rapier', 'piercing')))).toEqual(['disadvantage', 'plain']);
    const off = fight(pool(10, ALL), dummy(), dummy(), '5.1', 6);
    const old = (name: string) =>
      modeOfBlow(off.battle, off.a, off.foe, FAR, { action: blow(name, 'piercing', 'ranged') });
    expect([old('Light Crossbow'), old('Longbow')]).toEqual(['plain', 'disadvantage']);
    const newer = fight(pool(10, ALL), dummy(), dummy(), '5.2.1', 6);
    const crossbow = { action: blow('Light Crossbow', 'piercing', 'ranged') };
    expect(modeOfBlow(newer.battle, newer.a, newer.foe, FAR, crossbow)).toBe('disadvantage');
  });

  it('has what is shot past its range at one under water miss, from the bank too, and no spell', () => {
    const { battle, a, foe } = fight(pool(10, [16, 0, 20, 29]), dummy(), dummy(), '5.1', 6);
    const long = { far: true, long: true };
    const bow = blow('Longbow', 'piercing', 'ranged');
    expect(missesSurely(battle, a, foe, bow, long)).toBe(true);
    expect(missesSurely(battle, a, foe, bow, FAR)).toBe(false);
    expect(missesSurely(battle, a, foe, { ...bow, spell: true }, long)).toBe(false);
    expect(missesSurely(battle, foe, a, bow, long)).toBe(true);
    foe.at = cell(14, 10);
    expect(missesSurely(battle, a, foe, bow, long)).toBe(false);
  });

  it.each(EDITIONS)('lets one hold its breath a while before it goes without air (%s)', (edition) => {
    const { battle, a } = fight(pool(10, ALL), dummy({ hp: 50 }), monster(edition, 'aboleth'), edition, 4);
    const turn = () => {
      a.spent = freshTurn();
      return [...beginTurn(battle, a, rolls()), ...endTurn(battle, a, rolls())];
    };
    for (let round = 0; round < 10; round++) turn();
    const suffers = (beats: readonly Beat[]) => beats.some(({ is }) => is === 'condition' || is === 'down');
    expect([a.hp, hasCondition(a, 'exhaustion')]).toEqual([50, false]);
    expect([turn(), turn(), turn()].some(suffers)).toBe(true);
    const { foe } = fight(pool(10, ALL), dummy(), monster(edition, 'aboleth'), edition, 4);
    expect(foe.effects.find(({ name }) => name === IMMERSED)?.stifled).toBeUndefined();
  });
});

describe('what water does to some', () => {
  it.each([
    ['5.1', 1],
    ['5.2.1', 4],
  ] as const)('harms a fire elemental for each five feet it goes in it (%s)', (edition, each) => {
    const ground = pool(3, [12, 0, 14, 29]);
    const { battle, a } = fight(ground, monster(edition, 'fire-elemental'), dummy(), edition, 20);
    const way = Array.from({ length: 4 }, (_, nth) => cell(10 + nth, 10));
    const beats = walk(battle, a, way, 50, rolls([4, 6], [4, 6], [4, 6], [4, 6]));
    expect(dealtTo(beats, 'a')).toEqual({ cold: 3 * each });
  });

  it.each(EDITIONS)(
    'harms a vampire that ends its turn in running water, and keeps it from closing its wounds (%s)',
    (edition) => {
      const harmOf = (runs: boolean) => {
        const { battle, a } = fight(pool(3, ALL, runs), monster(edition, 'vampire'), dummy(), edition, 9);
        a.hp -= 50;
        const was = a.hp;
        beginTurn(battle, a, rolls());
        const healed = a.hp - was;
        return [healed, dealtTo(endTurn(battle, a, rolls()), 'a')];
      };
      const [still, running] = [harmOf(false), harmOf(true)];
      expect(running[1]).toEqual({ acid: 20 });
      expect(still[1]).toEqual({});
      expect([still[0], running[0]]).toEqual(edition === '5.1' ? [20, 0] : [still[0], still[0]]);
    }
  );

  it('has the slime of an aboleth under water sicken whoever hits it up close by the older rules', () => {
    const hits = (deep: number, ...save: [number, number][]) => {
      const { battle, a, foe } = fight(pool(deep, ALL), dummy({ hp: 90 }), monster('5.1', 'aboleth'));
      foe.creature = { ...foe.creature, ac: 5 };
      a.spent = freshTurn();
      const club = usesOf(battle, a, 'action').find(({ action }) => action.name === 'Club')!;
      const beats = perform(battle, a, club, { targets: ['foe'] }, rolls([18, 20], [17, 20], [3, 4], ...save));
      return { battle, a, beats };
    };
    const { battle, a, beats } = hits(20, FAIL, [2, 4]);
    expect(beats).toContainEqual(expect.objectContaining({ is: 'save', who: 'a', name: 'Mucous Cloud', dc: 14 }));
    const ill = a.effects.find(({ name }) => name === 'Mucous Cloud')!;
    expect([ill.boon?.ails, ill.boon?.airless, ill.turns]).toEqual(['disease', 'air', 1200]);
    for (let round = 0; round < 15; round++) beginTurn(battle, a, rolls());
    expect(a.hp).toBeGreaterThan(0);
    battle.ground = openGround(COLS, 30);
    settle(battle);
    for (let round = 0; round < 15; round++) beginTurn(battle, a, rolls());
    expect(a.hp).toBe(0);
    expect(hits(20, MADE).a.effects.map(({ name }) => name)).toEqual([IMMERSED]);
    expect(hits(5).beats.some(({ is }) => is === 'save')).toBe(false);
  });

  it('curses those about an aboleth under water as its own turn ends by the newer, who heal under water alone', () => {
    const { battle, a, foe } = fight(pool(20, ALL), dummy({ hp: 90 }), monster('5.2.1', 'aboleth'), '5.2.1');
    beginTurn(battle, a, rolls());
    expect(a.effects.map(({ name }) => name)).toEqual([IMMERSED]);
    battle.turn = 'foe';
    endTurn(battle, foe, rolls(FAIL));
    expect(a.effects.find(({ name }) => name === 'Mucus Cloud')?.boon).toMatchObject({ ails: 'curse' });
    hurt(battle, a, [{ type: 'fire', amount: 40 }], { name: 'x', by: 'foe' }, rolls());
    const was = a.hp;
    heal(battle, a, 5, 'x');
    expect(a.hp).toBe(was + 5);
    battle.ground = openGround(COLS, 30);
    settle(battle);
    expect(heal(battle, a, 5, 'x')).toContainEqual({ is: 'unhealed', who: 'a', name: 'Mucus Cloud' });
  });
});

describe('ruling water', () => {
  const RULER = casterOf({ 'control-water': 4 }, { hp: 100 });

  function ruling(ground: BattleGround, edition: RulesEdition = '5.1', foe: Creature = dummy({ hp: 90 })) {
    const { battle, a } = fight(ground, RULER, foe, edition, 5);
    a.spent = freshTurn();
    return { battle, a, foe: fighterIn(battle, 'foe') };
  }

  function rule(
    battle: Battle,
    a: Fighter,
    way: string,
    at = cell(15, 10),
    ...faces: [number, number][]
  ): Beat[] | null {
    battle.turn = 'a';
    a.spent = freshTurn();
    const again = battle.standing.length > 0;
    const use = handUsesOf(battle, a).find(
      (one) => one.way === way && one.isReady && (one.slot === undefined) === again
    );
    return use ? doByHand(battle, a, { key: use.key, at }, rolls(...faces)) : null;
  }

  it.each(EDITIONS)('is cast only where there is water, over some of it (%s)', (edition) => {
    const dry = ruling(openGround(COLS, 30), edition);
    expect(rule(dry.battle, dry.a, 'flood')).toBeNull();
    const { battle, a } = ruling(pool(5, [0, 0, 2, 2]), edition);
    const use = usesOf(battle, a, 'action').find(({ cast }) => cast?.way === 'flood')!;
    const area = areaOfSpell(use.cast!.spell, 4)!;
    expect(mayBePutAt(battle, a, use, area, cell(8, 8))).toBe(true);
    expect(mayBePutAt(battle, a, use, area, cell(30, 20))).toBe(false);
  });

  it('raises the water by twenty feet, spilling over the shore by the older rules alone, till it ends', () => {
    const ground = pool(3, [12, 0, 14, 29]);
    for (let col = 0; col < COLS; col++) ground.cells[cell(col, 14)] |= GROUND.solid;
    ground.cells[cell(17, 10)] |= GROUND.door;
    const [older, newer] = EDITIONS.map((edition) => {
      const { battle, a } = ruling({ ...ground }, edition);
      const tide = { is: 'tide', who: 'a', name: 'control-water', way: 'flood', rise: 20 };
      expect(rule(battle, a, 'flood')).toContainEqual(tide);
      return battle;
    });
    const deep = (battle: Battle, ...spots: [number, number][]) =>
      spots.map(([col, row]) => depthOfWater(battle.ground, cell(col, row)));
    expect(deep(older, [13, 10], [16, 10], [30, 10], [16, 14], [17, 10])).toEqual([23, 20, 0, 0, 0]);
    expect(deep(newer, [13, 10], [16, 10], [30, 10], [16, 14])).toEqual([23, 0, 0, 0]);
    expect(fighterIn(older, 'foe').effects.map(({ name }) => name)).toEqual([IMMERSED]);
    older.standing = [];
    settle(older);
    expect([deep(older, [13, 10], [16, 10]), fighterIn(older, 'foe').effects]).toEqual([[3, 0], []]);
  });

  it('raises none where all of the area is water, being a wave there', () => {
    const { battle, a } = ruling(pool(3, ALL));
    rule(battle, a, 'flood');
    expect(depthOfWater(battle.ground, cell(15, 10))).toBe(3);
  });

  it('parts it, and does another thing with it on a later turn for an action and no slot', () => {
    const { battle, a, foe } = ruling(pool(10, [12, 0, 24, 20], true));
    expect(foe.effects.map(({ name }) => name)).toEqual([IMMERSED]);
    rule(battle, a, 'part');
    expect([depthOfWater(battle.ground, foe.at), foe.effects, a.used['slot:4']]).toEqual([0, [], 1]);
    expect(rule(battle, a, 'flood', undefined)).not.toBeNull();
    expect([depthOfWater(battle.ground, foe.at), a.used['slot:4'], a.spent.action]).toEqual([20, 1, true]);
    expect(rule(battle, a, 'whirlpool')).toBeNull();
    expect(rule(battle, a, 'redirect')).not.toBeNull();
    expect(depthOfWater(battle.ground, foe.at)).toBe(0);
  });

  it.each(EDITIONS)(
    'has a trench fill over the next round once it is let go, or water does another thing there (%s)',
    (edition) => {
      for (const does of ['ends', 'flood']) {
        const { battle, a, foe } = ruling(pool(10, [12, 0, 24, 20], true), edition);
        rule(battle, a, 'part');
        const isEnd = does === 'ends';
        if (isEnd) stopHolding(battle, a);
        else rule(battle, a, 'flood');
        settle(battle);
        const more = isEnd ? 0 : 20;
        const depth = () => depthOfWater(battle.ground, foe.at);
        const pass = (who: Fighter) => {
          endTurn(battle, who, rolls());
          settle(battle);
          return depth();
        };
        expect([depth(), pass(a), pass(foe)]).toEqual([more, 5 + more, 10 + more]);
        expect(battle.standing.some(({ refill }) => refill)).toBe(false);
        expect(battle.standing).toHaveLength(isEnd ? 0 : 1);
      }
    }
  );

  it('does nothing any more with a trench that is filling again', () => {
    const { battle, a } = ruling(pool(10, [12, 0, 24, 20], true));
    rule(battle, a, 'part');
    stopHolding(battle, a);
    a.spent = freshTurn();
    expect(usesOf(battle, a, 'action').some(({ standing }) => standing)).toBe(false);
    expect(battle.standing.map(({ refill, forGood }) => [refill, forGood])).toEqual([[{ done: 0, of: 2 }, true]]);
  });

  const useFor = (battle: Battle, a: Fighter, way: string) => {
    battle.turn = 'a';
    a.spent = freshTurn();
    const again = battle.standing.length > 0;
    return handUsesOf(battle, a).find((one) => one.way === way && (one.slot === undefined) === again)!.key;
  };
  const chosen = (of: readonly { is: unknown; isOn: boolean }[]) => of.find(({ isOn }) => isOn)?.is;

  it('is cast over an area as large as its caster likes, up to a hundred feet a side', () => {
    const { battle, a } = ruling(pool(10, ALL, true));
    const key = useFor(battle, a, 'part');
    const { sizes, rises, ways } = waterChoicesBehind(battle, a, key)!;
    expect([sizes.map(({ is }) => is).slice(0, 3), sizes.length, chosen(sizes)]).toEqual([[100, 95, 90], 20, 100]);
    expect([rises, ways]).toEqual([[], []]);
    const small = sizes.find(({ is }) => is === 10)!.key;
    expect(chosen(waterChoicesBehind(battle, a, small)!.sizes)).toBe(10);
    expect(takenBy(battle, a, small, cell(15, 10))!.cells).toHaveLength(4);
    doByHand(battle, a, { key: small, at: cell(15, 10) }, rolls());
    expect(battle.standing[0].cells).toHaveLength(4);
    const dry = [...battle.ground.tides!].filter(([, deep]) => deep === 0);
    expect(dry).toHaveLength(4);
    const later = useFor(battle, a, 'flood');
    expect(waterChoicesBehind(battle, a, later)!.sizes).toEqual([]);
    doByHand(battle, a, { key: `${later}~wide:30` }, rolls());
    expect(battle.standing[0].cells).toHaveLength(4);
  });

  it('may do another thing with the water on a later turn from however far off its caster has gone', () => {
    const { battle, a } = ruling(pool(10, [25, 0, 39, 29]));
    a.at = cell(20, 10);
    rule(battle, a, 'flood', cell(30, 10));
    a.at = cell(0, 0);
    expect(rule(battle, a, 'part')).toContainEqual(expect.objectContaining({ is: 'tide', way: 'part' }));
  });

  it('raises the water by as much as its caster likes, up to twenty feet, and by as much anew later', () => {
    const { battle, a } = ruling(pool(3, [12, 0, 14, 29]));
    const key = useFor(battle, a, 'flood');
    const { rises } = waterChoicesBehind(battle, a, key)!;
    expect([rises.map(({ is }) => is), chosen(rises)]).toEqual([[20, 15, 10, 5], 20]);
    const beats = doByHand(battle, a, { key: rises[2].key, at: cell(15, 10) }, rolls());
    expect(beats).toContainEqual(expect.objectContaining({ is: 'tide', rise: 10 }));
    expect(depthOfWater(battle.ground, cell(13, 10))).toBe(13);
    const again = waterChoicesBehind(battle, a, useFor(battle, a, 'flood'))!;
    expect(chosen(again.rises)).toBe(10);
    doByHand(battle, a, { key: again.rises[0].key }, rolls());
    expect(depthOfWater(battle.ground, cell(13, 10))).toBe(23);
  });

  it('has water that runs run whichever way its caster likes, and none that does not run', () => {
    const still = ruling(pool(10, ALL));
    const { battle, a } = ruling(pool(10, ALL, true));
    expect(rule(still.battle, still.a, 'redirect')).toBeNull();
    const { ways } = waterChoicesBehind(battle, a, useFor(battle, a, 'redirect'))!;
    expect([ways.length, chosen(ways)]).toEqual([8, 'east']);
    const beats = doByHand(battle, a, { key: ways[3].key, at: cell(15, 10) }, rolls());
    expect(beats).toContainEqual(expect.objectContaining({ is: 'tide', way: 'redirect', toward: 'southWest' }));
    expect(battle.standing[0].water).toEqual({ toward: 'southWest' });
  });

  it('whirls in an area no smaller than fifty feet a side by the newer rules', () => {
    const [older, newer] = EDITIONS.map((edition) => {
      const { battle, a } = ruling(pool(30, ALL), edition);
      const key = useFor(battle, a, 'whirlpool');
      return waterChoicesBehind(battle, a, key)!.sizes.at(-1)!.is;
    });
    expect([older, newer]).toEqual([5, 50]);
  });

  it('keeps what is settled that goes with another way of casting it, as near as that lets it be', () => {
    const { battle, a } = ruling(pool(30, ALL, true), '5.2.1');
    const settled = (way: string, ids: string) => {
      const use = bentUseOf(battle, a, `${useFor(battle, a, way)}~${ids}`)!;
      const { sizes, rises } = waterChoicesBehind(battle, a, use.key)!;
      return [chosen(sizes), chosen(rises)];
    };
    expect(settled('flood', 'wide:30+rise:15')).toEqual([30, 15]);
    expect(settled('part', 'wide:30+rise:15')).toEqual([30, undefined]);
    expect(settled('whirlpool', 'wide:30')).toEqual([50, undefined]);
    expect(settled('flood', 'wide:9999+rise:x')).toEqual([100, 20]);
    expect(settled('flood', 'wide:1+rise:0')).toEqual([5, 5]);
  });

  it.each(EDITIONS)('whirls where it is wide and deep enough, drawing in and harming those in it (%s)', (edition) => {
    const { battle, a, foe } = ruling(pool(30, [12, 0, 39, 29]), edition);
    foe.at = cell(23, 10);
    const beats = rule(battle, a, 'whirlpool', cell(17, 10), [5, 8], [5, 8], FAIL)!;
    expect(beats).toContainEqual(expect.objectContaining({ is: 'walk', who: 'foe', how: 'pushed' }));
    expect(foe.at).toBe(cell(21, 10));
    expect([dealtTo(beats, 'foe'), hasCondition(foe, 'restrained')]).toEqual([{ bludgeoning: 10 }, true]);
    battle.turn = 'foe';
    const starts = beginTurn(battle, foe, rolls([4, 8], [4, 8], MADE));
    expect(dealtTo(starts, 'foe')).toEqual(edition === '5.1' ? { bludgeoning: 4 } : {});
    const ends = endTurn(battle, foe, rolls([4, 8], [4, 8], MADE));
    expect(dealtTo(ends, 'foe')).toEqual(edition === '5.1' ? {} : { bludgeoning: 4 });
  });

  it('has what flies go over the water, out of the reach of a whirlpool in it', () => {
    const catches = (speed: Creature['speed']): boolean[] => {
      const { battle, a, foe } = ruling(pool(30, [12, 0, 39, 29]), '5.1', dummy({ hp: 90, speed }));
      const under = foe.effects.some(({ name }) => name === IMMERSED);
      const beats = rule(battle, a, 'whirlpool', cell(17, 10))!;
      const asks = beginTurn(battle, foe, rolls()).some(({ is }) => is === 'save');
      return [under, beats.some(({ is }) => is === 'walk'), asks];
    };
    expect(catches({ walk: 30, fly: 30 })).toEqual([false, false, false]);
    expect(catches({ walk: 30 })).toEqual([true, true, true]);
  });

  it('is turned by a mind of its own on foes it catches, and never where it does nothing to them', () => {
    const worthOf = (battle: Battle, a: Fighter, way: string) => {
      battle.turn = 'a';
      a.spent = freshTurn();
      const use = usesOf(battle, a, 'action').find(({ cast }) => cast?.way === way);
      return use ? bestAim(battle, a, use, temperOf(a)).worth : 0;
    };
    const deep = ruling(pool(30, [12, 0, 39, 29]));
    expect(worthOf(deep.battle, deep.a, 'whirlpool')).toBeGreaterThan(0);
    const crowded = (over: Partial<Creature> = {}) => {
      const shore = ruling(pool(3, [16, 0, 18, 29]), '5.1', dummy({ hp: 90, ...over }));
      const more = battleOf(['foe2', 'foe3'].map((id, nth) => [id, dummy({ hp: 90, ...over }), 15, 12 + nth * 2]));
      shore.battle.fighters.push(...more.fighters);
      shore.a.at = cell(0, 0);
      return shore;
    };
    const shore = crowded();
    expect(worthOf(shore.battle, shore.a, 'flood')).toBeGreaterThan(0);
    expect(worthOf(shore.battle, shore.a, 'part')).toBeLessThanOrEqual(0);
    const [waded, sunk] = [3, 10].map((deep) => {
      const { battle, a } = crowded();
      battle.ground = { ...battle.ground, waters: new Map([...battle.ground.waters!].map(([at]) => [at, deep])) };
      for (const foe of battle.fighters.filter(({ side }) => side === 'foes')) foe.at += 2;
      return worthOf(battle, a, 'flood');
    });
    expect([waded > 0, sunk > 0]).toEqual([true, false]);
    const among = crowded();
    const { fighters } = among.battle;
    fighters.push(...battleOf(['b', 'c'].map((id) => [id, dummy({ hp: 90 }), 1, 1])).fighters);
    for (const [id, row] of Object.entries({ foe: 10, foe2: 12, foe3: 14, b: 6, c: 18 }))
      Object.assign(fighterIn(among.battle, id), {
        at: cell(15, row),
        side: id in { b: 0, c: 0 } ? among.a.side : 'foes',
      });
    among.battle.turn = 'a';
    const flood = usesOf(among.battle, among.a, 'action').find(({ cast }) => cast?.way === 'flood')!;
    expect(bestAim(among.battle, among.a, flood, temperOf(among.a)).aim.water!.across).toBeLessThan(100);
    const swims = crowded({ speed: { walk: 30, swim: 30 } });
    const flies = crowded({ speed: { walk: 30, fly: 30 } });
    for (const { battle, a } of [swims, flies]) expect(worthOf(battle, a, 'flood')).toBeLessThanOrEqual(0);
  });
});
