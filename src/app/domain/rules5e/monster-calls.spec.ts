import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { type BattleGround, feetBetween, GROUND, groundIs, openGround } from '@axe/domain/rules5e/battle-ground';
import { takeStep } from '@axe/domain/rules5e/choose';
import { doByHand, handReach, handUsesOf, prospectsOf } from '@axe/domain/rules5e/hand';
import { bring, die } from '@axe/domain/rules5e/harm';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { bestiaryOf } from '@axe/domain/rules5e/summon-blocks';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const COLS = 20;
const at = (col: number, row: number): number => row * COLS + col;

type Placed = Parameters<typeof battleOf>[0][number];

const monster = (edition: RulesEdition, id: string) => rulesShelf(edition).monster(id);

function fight(edition: RulesEdition, id: string, more: Placed[], ground: BattleGround = openGround(COLS, 20)): Battle {
  const battle = battleOf([['me', monster(edition, id), 4, 5], ...more], { edition, ground });
  battle.bestiary ??= bestiaryOf(rulesShelf(edition).monsters, edition);
  return battle;
}

const called = (battle: Battle, id: string) => battle.fighters.filter((one) => one.called?.id === id && !one.dead);
const ready = (battle: Battle, key: string) =>
  handUsesOf(battle, fighterIn(battle, 'me')).some((use) => use.key === key && use.isReady);
const does = (battle: Battle, key: string, more = {}, draw = rolls()): Beat[] | null =>
  doByHand(battle, fighterIn(battle, 'me'), { key, ...more }, draw);
const later = (battle: Battle): void => {
  const me = fighterIn(battle, 'me');
  beginTurn(battle, me, rolls());
};

describe('trees brought to life', () => {
  const wood = (...trees: number[]): BattleGround => ({
    ...openGround(COLS, 20),
    trees: trees.map((cell) => ({ at: cell, span: 1 })),
  });
  const KEY = 'action/spell/animate-trees/0';

  it('rise two at the most out of the trees within sixty feet, as the treant is but for its wits', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const battle = fight(
        edition,
        'treant',
        [['foe', dummy(), 15, 15]],
        wood(at(10, 5), at(4, 12), at(12, 2), at(19, 19))
      );
      const me = fighterIn(battle, 'me');
      expect(does(battle, KEY)).toBeNull();
      expect(does(battle, KEY, { points: [at(19, 19)] })).toBeNull();
      expect(does(battle, KEY, { points: [at(10, 5), at(4, 12), at(12, 2)] })).toBeNull();
      expect(does(battle, KEY, { points: [at(4, 12), at(12, 2)] })).not.toBeNull();
      const trees = called(battle, 'animated-tree');
      expect([edition, trees.length, trees[0].side, trees[0].maxHp]).toEqual([edition, 2, me.side, 138]);
      expect(trees.map(({ creature: { scores } }) => [scores[3], scores[5]])).toEqual([
        [1, 1],
        [1, 1],
      ]);
      const told = trees[0].creature.actions?.map(({ name }) => name);
      expect(told).toEqual(edition === '5.1' ? ['Slam'] : ['Multiattack', 'Slam', 'Hail of Bark']);
      expect(trees[0].initiative < me.initiative && trees[0].initiative > me.initiative - 1).toBe(edition === '5.2.1');
      later(battle);
      expect(ready(battle, KEY)).toBe(false);
    }
  });

  it('are none where no tree stands near', () => {
    expect(ready(fight('5.2.1', 'treant', [['foe', dummy(), 15, 15]], wood(at(19, 19))), KEY)).toBe(false);
  });

  it('stand still again as the treant dies or goes farther off than a hundred and twenty feet', () => {
    const grown = (): Battle => {
      const wide = openGround(40, 20);
      const battle = battleOf(
        [
          ['me', monster('5.1', 'treant'), 4, 5],
          ['foe', dummy(), 15, 15],
        ],
        {
          edition: '5.1',
          ground: { ...wide, trees: [{ at: 5 * 40 + 10, span: 1 }] },
        }
      );
      battle.bestiary ??= bestiaryOf(rulesShelf('5.1').monsters, '5.1');
      does(battle, KEY, { at: 5 * 40 + 10 });
      expect(called(battle, 'animated-tree').length).toBe(1);
      return battle;
    };
    const slain = grown();
    die(slain, fighterIn(slain, 'me'), rolls());
    beginTurn(slain, fighterIn(slain, 'foe'), rolls());
    expect(called(slain, 'animated-tree')).toEqual([]);
    const parted = grown();
    fighterIn(parted, 'me').at = 5 * 40 + 37;
    beginTurn(parted, fighterIn(parted, 'foe'), rolls());
    expect(called(parted, 'animated-tree')).toEqual([]);
  });

  it('are turned back one at a time with a bonus action by the older rules', () => {
    const battle = fight('5.1', 'treant', [['foe', dummy(), 15, 15]], wood(at(10, 5), at(4, 12)));
    expect(ready(battle, 'bonus/deed/Animate Trees')).toBe(false);
    does(battle, KEY, { points: [at(10, 5), at(4, 12)] });
    const [first, second] = called(battle, 'animated-tree');
    does(battle, 'bonus/deed/Animate Trees', { targets: [second.id] });
    expect(called(battle, 'animated-tree')).toEqual([first]);
  });

  it('leave the ground they stood on free, and root where they are last once the treant is dead', () => {
    const [own, other] = [at(10, 5), at(4, 12)];
    const barred = GROUND.solid | GROUND.opaque;
    const ground = openGround(COLS, 20);
    for (const cell of [own, own + 1, other]) ground.cells[cell] = barred;
    ground.trees = [
      { id: 'oak', at: own, span: 1, cells: [own, own + 1], bars: barred },
      { id: 'elm', at: other, span: 1, cells: [other], bars: barred },
    ];
    ground.plants = ground.trees.map(({ at: cell, span }) => ({ at: cell, span }));
    const battle = fight('5.1', 'treant', [['foe', dummy(), 15, 15]], ground);
    const stands = (): unknown[] => [
      battle.ground.trees?.map(({ id }) => id),
      battle.ground.plants?.map((plant) => plant.at),
      [...battle.ground.cells.keys()].filter((cell) => groundIs(battle.ground, cell, GROUND.solid)),
    ];
    does(battle, KEY, { points: [own] });
    expect(stands()).toEqual([['elm'], [other], [other]]);
    const went = at(12, 8);
    called(battle, 'animated-tree')[0].at = went;
    die(battle, fighterIn(battle, 'me'), rolls());
    beginTurn(battle, fighterIn(battle, 'foe'), rolls());
    expect(stands()).toEqual([
      ['elm', 'oak'],
      [other, went],
      [went, went + 1, other],
    ]);
    expect(battle.objects ?? []).toEqual([]);
  });

  it('leave a grove they stood in as it was, and nothing where they are last', () => {
    const grove = [at(10, 5), at(11, 5)];
    const battle = fight('5.1', 'treant', [['foe', dummy(), 15, 15]], wood(...grove));
    does(battle, KEY, { points: [grove[0]] });
    const [tree] = called(battle, 'animated-tree');
    expect([battle.ground.trees?.map((one) => one.at), tree.madeOf]).toEqual([grove, undefined]);
  });

  it('are woken by a treant left to itself', () => {
    const battle = fight('5.2.1', 'treant', [['foe', dummy({ hp: 200 }), 15, 5]], wood(at(10, 5), at(4, 12)));
    takeStep(battle, fighterIn(battle, 'me'), rolls());
    for (let n = 0; n < 4; n++) takeStep(battle, fighterIn(battle, 'me'), rolls());
    expect(called(battle, 'animated-tree').length).toBe(2);
  });
});

describe('the children of the night', () => {
  const KEY = 'action/spell/children-of-the-night/0';
  const BATS = `${KEY}/swarm-of-bats`;
  const calls = (outdoors: boolean): Battle =>
    fight('5.1', 'vampire', [['foe', dummy(), 15, 15]], { ...openGround(COLS, 20), outdoors });

  it('come after as many rounds as a die says, as many swarms as two dice do', () => {
    const battle = calls(false);
    does(battle, BATS, {}, rolls([3, 4], [2, 4], [2, 4]));
    expect(called(battle, 'swarm-of-bats').concat(called(battle, 'swarm-of-rats'))).toEqual([]);
    later(battle);
    expect(battle.fighters.length).toBe(2);
    later(battle);
    expect(battle.fighters.length).toBe(7);
    expect(battle.fighters.slice(2).every(({ creature }) => creature.swarm)).toBe(true);
  });

  it('are bats or rats as a hand says, or wolves out of doors', () => {
    const offered = (outdoors: boolean): string[] => {
      const battle = calls(outdoors);
      return handUsesOf(battle, fighterIn(battle, 'me'))
        .filter(({ key }) => key.startsWith(KEY))
        .map(({ key }) => key.slice(KEY.length + 1))
        .sort();
    };
    expect([offered(false), offered(true)]).toEqual([
      ['swarm-of-bats', 'swarm-of-rats'],
      ['swarm-of-bats', 'swarm-of-rats', 'wolf'],
    ]);
    const comes = (outdoors: boolean, way: string, ...dice: [number, number][]): number => {
      const battle = calls(outdoors);
      does(battle, `${KEY}/${way}`, {}, rolls(...dice));
      later(battle);
      return called(battle, way).length;
    };
    expect(comes(false, 'swarm-of-rats', [3, 4], [2, 4], [1, 4])).toBe(5);
    expect(comes(true, 'swarm-of-bats', [3, 4], [2, 4], [1, 4])).toBe(5);
    expect(comes(true, 'wolf', [3, 6], [2, 6], [2, 6], [1, 4])).toBe(7);
  });

  it('are called by no vampire that sunlight shines on', () => {
    const battle = calls(false);
    expect(ready(battle, BATS)).toBe(true);
    const sheds = { bright: 60, dim: 0 };
    fighterIn(battle, 'foe').effects.push({ name: 'Lantern', from: 'foe', boon: { sheds } });
    expect(ready(battle, BATS)).toBe(true);
    fighterIn(battle, 'foe').effects.push({ name: 'Sun', from: 'foe', boon: { sheds: { ...sheds, sun: true } } });
    expect(ready(battle, BATS)).toBe(false);
  });

  it('go as the vampire sends them away with a bonus action', () => {
    const battle = calls(false);
    does(battle, BATS, {}, rolls([1, 4], [1, 4], [1, 4]));
    later(battle);
    expect(battle.fighters.length).toBe(4);
    does(battle, 'bonus/deed/Children of the Night');
    expect(battle.fighters.filter(({ dead }) => !dead).length).toBe(2);
  });
});

describe('a specter out of a body', () => {
  const KEY = 'action/spell/create-specter/0';
  const slay = (edition: RulesEdition, col: number, type: 'humanoid' | 'beast' = 'humanoid'): Battle => {
    const battle = fight(edition, 'wraith', [
      ['foe', dummy({ type }), col, 5],
      ['foe2', dummy(), 15, 15],
    ]);
    die(battle, fighterIn(battle, 'foe'), rolls());
    return battle;
  };

  it('rises where a humanoid died within ten feet, once for each body', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const battle = slay(edition, 6);
      expect(does(battle, KEY, { at: at(5, 6) })).toBeNull();
      does(battle, KEY, { at: at(6, 5) });
      expect(called(battle, 'specter').map((one) => [one.at, one.side])).toEqual([[at(6, 5), 'party']]);
      later(battle);
      expect(ready(battle, KEY)).toBe(false);
    }
  });

  it('rises out of no body farther off, of no other kind, and of none dead for more than a minute', () => {
    expect(ready(slay('5.2.1', 7), KEY)).toBe(false);
    expect(ready(slay('5.2.1', 6, 'beast'), KEY)).toBe(false);
    const old = slay('5.2.1', 6);
    old.round += 10;
    expect(ready(old, KEY)).toBe(true);
    old.round += 1;
    expect(ready(old, KEY)).toBe(false);
  });

  it('is never the eighth under one wraith, and stays as that one dies', () => {
    const battle = slay('5.2.1', 6);
    const me = fighterIn(battle, 'me');
    for (let n = 0; n < 7; n++) {
      fighterIn(battle, 'foe').risen = undefined;
      does(battle, KEY, { at: at(6, 5) });
      me.spent.action = undefined;
    }
    fighterIn(battle, 'foe').risen = undefined;
    expect([called(battle, 'specter').length, ready(battle, KEY)]).toEqual([7, false]);
    die(battle, me, rolls());
    beginTurn(battle, fighterIn(battle, 'foe2'), rolls());
    expect(called(battle, 'specter').length).toBe(7);
  });

  it('is what a wraith left to itself makes of one', () => {
    const battle = slay('5.2.1', 6);
    const me = fighterIn(battle, 'me');
    fighterIn(battle, 'foe2').hp = 200;
    for (let n = 0; n < 6 && called(battle, 'specter').length < 1; n++) takeStep(battle, me, rolls());
    expect(called(battle, 'specter').length).toBe(1);
  });
});

describe('chains brought to life', () => {
  const KEY = 'action/spell/animate-chains/0/chains-4';
  const lashed = (): Battle => {
    const battle = fight('5.1', 'chain-devil', [
      ['foe', dummy({ hp: 300 }), 5, 5],
      ['foe2', dummy({ hp: 300 }), 5, 7],
    ]);
    does(battle, KEY, { points: [at(6, 6), at(4, 7), at(6, 4), at(7, 5)] });
    later(battle);
    return battle;
  };

  it('are four things that do nothing by themselves, hard to break', () => {
    const chains = called(lashed(), 'animated-chain');
    expect(chains.map(({ idle, hp, creature: { ac } }) => [idle, hp, ac])).toEqual(Array(4).fill([true, 20, 20]));
  });

  it('are as many as the devil likes of those it sees, up to four', () => {
    const battle = fight('5.1', 'chain-devil', [['foe', dummy({ hp: 300 }), 5, 5]]);
    const ways = handUsesOf(battle, fighterIn(battle, 'me')).flatMap(({ key, name }) =>
      name === 'animate-chains' ? [key] : []
    );
    expect(ways).toEqual([4, 3, 2, 1].map((count) => `action/spell/animate-chains/0/chains-${count}`));
    does(battle, ways[2], { points: [at(6, 6), at(4, 7)] });
    expect(called(battle, 'animated-chain').map((one) => one.at)).toEqual([at(6, 6), at(4, 7)]);
  });

  it('each strike once more as the devil strikes several blows, but for one that holds somebody', () => {
    const battle = lashed();
    const me = fighterIn(battle, 'me');
    const lashes = () => handUsesOf(battle, me).filter(({ by }) => by !== undefined);
    expect(lashes()).toEqual([]);
    does(battle, 'action/blow/Chain', { targets: ['foe'] }, rolls([2, 20]));
    expect(lashes().length).toBe(4);
    const [first] = lashes();
    const reached = prospectsOf(battle, me, first.key, handReach(battle, me));
    expect(reached.length).toBeGreaterThan(0);
    const beats = does(battle, first.key, { targets: [reached[0].who] }, rolls([15, 20]));
    expect(beats).toContainEqual(expect.objectContaining({ is: 'attack', who: first.by, hit: true }));
    expect(lashes().map(({ by }) => by)).not.toContain(first.by);
    later(battle);
    does(battle, 'action/blow/Chain', { targets: ['foe2'] }, rolls([2, 20]));
    expect(lashes().map(({ by }) => by)).not.toContain(first.by);
    expect(lashes().length).toBe(3);
  });

  it('strike beside the blows of a devil left to itself', () => {
    const battle = lashed();
    const me = fighterIn(battle, 'me');
    const all: Beat[] = [];
    for (let n = 0; n < 12; n++) all.push(...(takeStep(battle, me, rolls()) ?? []));
    const blows = all.flatMap((beat) => (beat.is === 'attack' ? [beat.who] : []));
    expect(blows.filter((who) => who === 'me').length).toBe(2);
    expect(new Set(blows).size).toBe(5);
  });

  it('are but chains again as the devil can do nothing', () => {
    const battle = lashed();
    bring(battle, fighterIn(battle, 'me'), { is: 'stunned' }, { name: 'blow', by: 'foe' });
    expect(called(battle, 'animated-chain')).toEqual([]);
  });
});

describe('a sword let go of', () => {
  const KEY = 'action/spell/flying-sword/0';
  const loose = (): Battle => {
    const battle = fight('5.1', 'solar', [['foe', dummy({ hp: 300 }), 15, 5]]);
    does(battle, KEY);
    return battle;
  };

  it('hovers beside the solar, which strikes no more with it by hand', () => {
    const battle = loose();
    const [sword] = battle.standing;
    const me = fighterIn(battle, 'me');
    expect(feetBetween(battle.ground.grid, me, { at: sword.at!, span: 1 })).toBeLessThanOrEqual(5);
    expect(battle.fighters.some((one) => one.at === sword.at)).toBe(false);
    later(battle);
    expect([
      ready(battle, 'action/blow/Greatsword'),
      ready(battle, 'action/blow/Slaying Longbow'),
      ready(battle, KEY),
    ]).toEqual([false, true, false]);
  });

  it('flies fifty feet and strikes for a bonus action, as hard as in the hand', () => {
    const battle = loose();
    const beats = does(battle, 'bonus/standing/flying-sword', { targets: ['foe'] }, rolls([10, 20]));
    expect(beats).toContainEqual(expect.objectContaining({ is: 'attack', hit: true }));
    const attack = beats!.find((beat) => beat.is === 'attack');
    expect(attack?.is === 'attack' && attack.roll?.bonus).toBe(15);
    expect(fighterIn(battle, 'foe').hp).toBeLessThan(300 - 30);
  });

  it('comes back for a bonus action, and falls as the solar dies', () => {
    const battle = loose();
    does(battle, 'bonus/deed/Flying Sword');
    expect(battle.standing).toEqual([]);
    later(battle);
    expect(ready(battle, 'action/blow/Greatsword')).toBe(true);
    const slain = loose();
    die(slain, fighterIn(slain, 'me'), rolls());
    beginTurn(slain, fighterIn(slain, 'foe'), rolls());
    expect(slain.standing).toEqual([]);
  });
});
