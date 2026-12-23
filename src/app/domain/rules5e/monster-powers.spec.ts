import type { Beat, Fighter } from '@axe/domain/rules5e/battle';
import { boonsOf, freshTurn } from '@axe/domain/rules5e/battle';
import { feetBetween, footprintOf, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { takeLegendary } from '@axe/domain/rules5e/choose';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { does, HIT, met, ONE, under, useOf } from '@axe/testing/rules5e-met';

const COLS = 20;
const cell = (col: number, row: number): number => row * COLS + col;
const saved = (beats: readonly Beat[]): string[] => beats.flatMap((beat) => (beat.is === 'save' ? [beat.who] : []));
const tough = (over: Partial<Creature> = {}): Creature => dummy({ hp: 500, ...over });

describe('what is asked of each creature in the space of another', () => {
  it.each([
    ['5.1', 'air-elemental', 'Whirlwind'],
    ['5.1', 'water-elemental', 'Whelm'],
    ['5.2.1', 'water-elemental', 'Whelm'],
  ] as const)('is asked of all of those there, however many and of whichever side (%s %s)', (edition, id, name) => {
    const tiny: Partial<Creature> = { size: 'tiny' };
    const [col, row] = [8, 5];
    const battle = battleOf(
      [
        ['foe', rulesShelf(edition).monster(id), col, row],
        ['a', tough(tiny), col, row],
        ['b', tough(tiny), col, row],
        ['c', tough(tiny), col + 1, row],
        ['d', tough(tiny), col, row + 1],
        ['e', tough(tiny), col + 1, row + 1],
        ['foe2', tough(tiny), col + 1, row + 1],
        ['beside', tough(tiny), col - 1, row],
      ],
      { edition }
    );
    const foe = fighterIn(battle, 'foe');
    const use = usesOf(battle, foe, 'action').find(({ action }) => action.name === name)!;
    const beats = perform(battle, foe, use, {}, rolls());
    expect([...new Set(saved(beats))].sort()).toEqual(['a', 'b', 'c', 'd', 'e', 'foe2']);
  });

  it('is asked of nobody up in the air over that space', () => {
    const battle = battleOf(
      [
        ['foe', rulesShelf('5.1').monster('air-elemental'), 8, 5],
        ['a', tough({ size: 'tiny' }), 8, 5],
        ['b', tough({ size: 'tiny', speed: { walk: 0, fly: 60 } }), 8, 5],
      ],
      { edition: '5.1' }
    );
    const [foe, b] = ['foe', 'b'].map((id) => fighterIn(battle, id));
    foe.stirred = true;
    b.up = 40;
    const use = usesOf(battle, foe, 'action').find(({ action }) => action.name === 'Whirlwind')!;
    expect(saved(perform(battle, foe, use, {}, rolls()))).toEqual(['a']);
  });

  it('is had to do by hand with nobody to pick', () => {
    const battle = battleOf([
      ['me', rulesShelf('5.2.1').monster('water-elemental'), 8, 5],
      ['foe', tough(), 8, 5],
    ]);
    const me = fighterIn(battle, 'me');
    expect(handUsesOf(battle, me).find(({ name }) => name === 'Whelm')).toMatchObject({ asks: 'nothing' });
    expect(saved(doByHand(battle, me, { key: 'action/deed/Whelm' }, rolls()) ?? [])).toEqual(['foe']);
  });
});

describe('one the whirlwind of an air elemental throws', () => {
  it('flies across the space it was in, the elemental itself being in nobody’s way', () => {
    const landed = [1, 2, 3, 4, 5, 6, 7, 8].map((way) => {
      const at = met('5.1', 'air-elemental');
      at.a.at = at.foe.at;
      at.friend.at = 0;
      const beats = does(at, 'Whirlwind', ONE, [1, 8], [1, 8], [1, 8], [way, 8]);
      expect(saved(beats)).toEqual(['a']);
      return feetBetween(at.battle.ground.grid, { at: at.foe.at, span: 1 }, at.a);
    });
    expect(landed).toEqual(Array(8).fill(20));
  });
});

describe('charms of a dryad', () => {
  it('are ended one at a time with a bonus action by the older rules, the one it picks', () => {
    const battle = battleOf(
      [
        ['me', rulesShelf('5.1').monster('dryad'), 5, 5],
        ['foe', tough({ type: 'beast' }), 6, 5],
        ['foe2', tough({ type: 'beast' }), 5, 6],
      ],
      { edition: '5.1' }
    );
    const [me, foe, foe2] = ['me', 'foe', 'foe2'].map((id) => fighterIn(battle, id));
    const KEY = 'bonus/deed/End Fey Charm';
    const isReady = (): boolean => handUsesOf(battle, me).some(({ key, isReady: is }) => key === KEY && is);
    expect(isReady()).toBe(false);
    for (const one of [foe, foe2]) {
      me.spent = freshTurn();
      doByHand(battle, me, { key: 'action/deed/Fey Charm', targets: [one.id] }, rolls(ONE));
    }
    expect([under(foe), under(foe2)]).toEqual([['charmed'], ['charmed']]);
    expect([isReady(), handUsesOf(battle, me).find(({ key }) => key === KEY)?.asks]).toEqual([true, 'anyone']);
    expect(doByHand(battle, me, { key: KEY, targets: ['foe2'] }, rolls())).not.toBeNull();
    expect([under(foe), under(foe2)]).toEqual([['charmed'], []]);
  });

  it('last a day by the newer rules, and end as it charms another', () => {
    const battle = battleOf([
      ['me', rulesShelf('5.2.1').monster('dryad'), 5, 5],
      ['foe', tough(), 6, 5],
      ['foe2', tough(), 5, 6],
    ]);
    const [me, foe, foe2] = ['me', 'foe', 'foe2'].map((id) => fighterIn(battle, id));
    const charm = (one: Fighter): void => {
      me.spent = freshTurn();
      const { key } = handUsesOf(battle, me).find(({ name }) => name === 'charm-monster')!;
      doByHand(battle, me, { key, targets: [one.id] }, rolls(ONE));
    };
    charm(foe);
    expect([under(foe), foe.effects.find(({ condition }) => condition === 'charmed')?.turns]).toEqual([
      ['charmed'],
      14400,
    ]);
    charm(foe2);
    expect([under(foe), under(foe2)]).toEqual([[], ['charmed']]);
  });
});

describe('the bite of a death dog by the newer rules', () => {
  it('takes some of the most hit points of one it poisoned already at each save that fails after', () => {
    const at = met('5.2.1', 'death-dog');
    does(at, 'Bite', HIT, [2, 4], ONE);
    expect([under(at.a), at.a.maxHp]).toEqual([['poisoned'], 500]);
    does(at, 'Bite', HIT, [2, 4], ONE, [7, 10]);
    expect([under(at.a), at.a.maxHp]).toEqual([['poisoned'], 493]);
    does(at, 'Bite', HIT, [2, 4], [20, 20]);
    expect(at.a.maxHp).toBe(493);
  });
});

describe('the teleporting of a solar by the newer rules', () => {
  it('bursts where it comes to, on whoever is there, and not where it was', () => {
    const battle = battleOf([
      ['foe', rulesShelf('5.2.1').monster('solar'), 4, 4],
      ['a', tough(), 13, 5],
      ['b', tough(), 13, 7],
      ['far', tough(), 19, 19],
    ]);
    const foe = fighterIn(battle, 'foe');
    const only = foe.creature.legendary!.filter(({ name }) => name === 'Radiant Teleport');
    foe.creature = { ...foe.creature, legendary: only };
    battle.turn = 'far';
    const beats = takeLegendary(battle, foe, rolls(ONE, ONE));
    expect(beats.map(({ is }) => is).slice(0, 4)).toEqual(['use', 'walk', 'use', 'save']);
    expect(beats.find(({ is }) => is === 'walk')).toMatchObject({ how: 'step', way: [cell(4, 4), foe.at] });
    const { grid } = battle.ground;
    expect(saved(beats).sort()).toEqual(['a', 'b']);
    expect(['a', 'b'].every((id) => feetBetween(grid, foe, fighterIn(battle, id)) <= 10)).toBe(true);
    expect(fighterIn(battle, 'a').hp).toBeLessThan(500);
  });

  it('has nothing burst that it does by itself in its turn', () => {
    const battle = battleOf([['me', rulesShelf('5.2.1').monster('solar'), 4, 4]]);
    const names = handUsesOf(battle, fighterIn(battle, 'me')).map(({ name }) => name);
    expect(names).not.toContain('Radiant Burst');
  });
});

describe('the negative energy a mummy lord unleashes by the older rules', () => {
  it('keeps all in sixty feet of it from regaining hit points, those behind a wall as well', () => {
    const ground = openGround(COLS, COLS);
    for (let row = 0; row < COLS; row++) ground.cells[cell(10, row)] = GROUND.solid | GROUND.opaque;
    const battle = battleOf(
      [
        ['foe', rulesShelf('5.1').monster('mummy-lord'), 5, 5],
        ['a', tough(), 7, 5],
        ['b', tough(), 13, 5],
        ['far', tough(), 19, 5],
      ],
      { edition: '5.1', ground }
    );
    const [foe, a, b, far] = ['foe', 'a', 'b', 'far'].map((id) => fighterIn(battle, id));
    const use = usesOf(battle, foe, 'legendary').find(({ action }) => action.name === 'Channel Negative Energy')!;
    const beats = perform(battle, foe, use, { at: foe.at }, rolls());
    expect(saved(beats)).toEqual([]);
    expect([a, b, far].map((one) => boonsOf(one).some(({ unhealed }) => unhealed))).toEqual([true, true, false]);
  });
});

describe('the bellow of a tarrasque by the newer rules', () => {
  it('harms the things in it that nobody wears or carries as well as the creatures', () => {
    const at = met('5.2.1', 'tarrasque');
    const things = [
      { id: 'barrel', kind: 'barrel', cells: [cell(3, 5)] },
      { id: 'behind', kind: 'barrel', cells: [cell(18, 5)] },
    ];
    at.battle.floor = { things: () => things as never, doors: new Set(), natural: false, isKnown: () => true };
    const beats = does(at, 'Thunderous Bellow', ONE, ONE);
    const struck = beats.flatMap((beat) => (beat.is === 'struck' ? [beat] : []));
    expect(struck).toHaveLength(1);
    expect(JSON.stringify(struck)).toContain('barrel');
    expect(saved(beats)).toContain('a');
  });
});

describe('one a shambling mound engulfs by the newer rules', () => {
  it.each([
    ['medium', true],
    ['large', false],
  ] as const)('is pulled into its space, held there, where it is no larger than medium (%s)', (size, isIn) => {
    const at = met('5.2.1', 'shambling-mound', { size });
    if (size === 'large') at.a.at -= 1;
    does(at, 'Engulf', ONE);
    const { grid } = at.battle.ground;
    const space = footprintOf(grid, at.foe);
    expect([space.includes(at.a.at), under(at.a).includes('grappled')]).toEqual([isIn, isIn]);
  });

  it('goes along with it, and is out of it once it gets loose', () => {
    const at = met('5.2.1', 'shambling-mound');
    does(at, 'Engulf', ONE);
    expect(feetBetween(at.battle.ground.grid, at.foe, at.a)).toBe(0);
    expect(at.a.effects.some(({ carried }) => carried)).toBe(true);
    beginTurn(at.battle, at.a, rolls());
    expect(useOf(at, 'Engulf')).toBeUndefined();
  });
});
