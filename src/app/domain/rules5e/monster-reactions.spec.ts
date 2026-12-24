import { askingWith } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { feetBetween, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import { strike } from '@axe/domain/rules5e/blows';
import { armourOf } from '@axe/domain/rules5e/conditions';
import { cryingOf, hearsCry } from '@axe/domain/rules5e/cries';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { wearerOf } from '@axe/domain/rules5e/stood-by';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { walk } from '@axe/domain/rules5e/walking';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const COLS = 20;
const at = (col: number, row: number): number => row * COLS + col;

type Placed = Parameters<typeof battleOf>[0][number];

const monster = (edition: RulesEdition, id: string) => rulesShelf(edition).monster(id);

const blowOf = ({ creature }: Fighter, name: string): AttackAction => {
  const found = (creature.actions ?? []).find((one): one is AttackAction => one.kind === 'attack' && one.name === name);
  if (!found) throw new Error(`no ${name}`);
  return found;
};

const reactionsIn = (beats: readonly Beat[]): string[][] =>
  beats.flatMap((beat) =>
    beat.is === 'use' && beat.as === 'reaction' ? [[beat.who, beat.name, ...beat.targets]] : []
  );

const attackIn = (beats: readonly Beat[]) => {
  const [found] = beats.flatMap((beat) => (beat.is === 'attack' ? [beat] : []));
  return found;
};

const hurtIn = (beats: readonly Beat[], who: string): number =>
  beats.reduce((sum, beat) => sum + (beat.is === 'hurt' && beat.who === who ? beat.amount : 0), 0);

describe('a rock caught', () => {
  const hurl = (name: string, ...faces: Parameters<typeof rolls>): { beats: Beat[]; giant: Fighter } => {
    const battle = battleOf(
      [
        name === 'Rock'
          ? ['me', monster('5.1', 'hill-giant'), 1, 1]
          : ['me', monster('5.2.1', 'bugbear-warrior'), 9, 1],
        ['foe', monster('5.1', 'stone-giant'), 10, 1],
      ],
      { edition: '5.1' }
    );
    const [me, giant] = [fighterIn(battle, 'me'), fighterIn(battle, 'foe')];
    return { beats: strike(battle, me, blowOf(me, name), giant, rolls(...faces)), giant };
  };

  it('does its weight no harm to whoever makes the save for it, and all of it to whoever does not', () => {
    const caught = hurl('Rock', [15, 20], [10, 20]);
    expect(reactionsIn(caught.beats)).toEqual([['foe', 'Rock Catching', 'me']]);
    expect(caught.beats).toContainEqual(
      expect.objectContaining({ is: 'save', who: 'foe', ability: 'dex', dc: 10, made: true })
    );
    expect([hurtIn(caught.beats, 'foe'), caught.giant.reacted]).toEqual([0, true]);
    const dropped = hurl('Rock', [15, 20], [1, 20]);
    expect(dropped.beats).toContainEqual(expect.objectContaining({ is: 'save', who: 'foe', made: false }));
    expect(hurtIn(dropped.beats, 'foe')).toBeGreaterThan(0);
  });

  it('is no answer to a blow from near', () => {
    const { beats } = hurl('Light Hammer', [19, 20]);
    expect([reactionsIn(beats), hurtIn(beats, 'foe') > 0]).toEqual([[], true]);
  });
});

describe('a guardian and whoever wears its amulet', () => {
  const guard = (edition: RulesEdition, more: Placed[] = [], col = 6): Battle =>
    battleOf(
      [
        ['me', dummy({ ac: 10 }), 4, 5],
        ['foeMage', dummy({ id: 'mage', ac: 13, scores: [10, 10, 10, 17, 10, 10] }), 5, 5],
        ['foeGuardian', monster(edition, 'shield-guardian'), col, 5],
        ...more,
      ],
      { edition }
    );
  const hit = (battle: Battle, ...faces: Parameters<typeof rolls>) => {
    const [me, mage] = [fighterIn(battle, 'me'), fighterIn(battle, 'foeMage')];
    return strike(battle, me, blowOf(me, 'Club'), mage, rolls(...faces));
  };

  it('hangs the amulet about the neck of the cleverest of the band it came with', () => {
    const battle = guard('5.1', [['foeBrute', dummy({ id: 'brute' }), 8, 8]]);
    expect(wearerOf(battle, fighterIn(battle, 'foeGuardian'))?.id).toBe('foeMage');
    const alone = battleOf([
      ['foeGuardian', monster('5.1', 'shield-guardian'), 1, 1],
      ['me', dummy(), 5, 5],
    ]);
    expect(wearerOf(alone, fighterIn(alone, 'foeGuardian'))).toBeUndefined();
  });

  it('is two harder to hit by the older rules, before the blow is rolled', () => {
    const beats = hit(guard('5.1'), [10, 20]);
    expect(reactionsIn(beats)).toEqual([['foeGuardian', 'Shield', 'foeMage']]);
    expect(attackIn(beats)).toMatchObject({ ac: 15, hit: false });
  });

  it('is five harder by the newer, once hit, and stays so till the guardian’s next turn', () => {
    const battle = guard('5.2.1');
    const mage = fighterIn(battle, 'foeMage');
    const beats = hit(battle, [10, 20]);
    expect(reactionsIn(beats)).toEqual([['foeGuardian', 'Protection', 'foeMage']]);
    expect(attackIn(beats)).toMatchObject({ ac: 18, hit: false });
    expect(armourOf(mage)).toBe(18);
    beginTurn(battle, fighterIn(battle, 'foeGuardian'), rolls());
    expect(armourOf(mage)).toBe(13);
  });

  it('is not covered where that would not turn the blow aside, nor from farther off than five feet', () => {
    expect(reactionsIn(hit(guard('5.2.1'), [19, 20]))).toEqual([]);
    expect(reactionsIn(hit(guard('5.2.1', [], 8), [10, 20]))).toEqual([]);
    expect(reactionsIn(hit(guard('5.1', [], 8), [10, 20]))).toEqual([]);
  });
});

describe('a blow redirected', () => {
  const boss = (more: Placed[]): Battle =>
    battleOf([['me', dummy(), 4, 5], ['foeBoss', monster('5.2.1', 'goblin-boss'), 5, 5], ...more]);
  const swing = (battle: Battle) => {
    const [me, foe] = [fighterIn(battle, 'me'), fighterIn(battle, 'foeBoss')];
    return strike(battle, me, blowOf(me, 'Club'), foe, rolls([19, 20]));
  };

  it('is taken by one beside the boss, who changes places with it', () => {
    const battle = boss([['foeAlly', dummy({ size: 'small', ac: 13 }), 6, 5]]);
    const beats = swing(battle);
    expect(reactionsIn(beats)).toEqual([['foeBoss', 'Redirect Attack', 'foeAlly']]);
    expect(attackIn(beats)).toMatchObject({ target: 'foeAlly', ac: 13, hit: true });
    expect([fighterIn(battle, 'foeAlly').at, fighterIn(battle, 'foeBoss').at]).toEqual([at(5, 5), at(6, 5)]);
    expect([hurtIn(beats, 'foeAlly') > 0, hurtIn(beats, 'foeBoss')]).toEqual([true, 0]);
  });

  it('is taken by nobody where one of the two is in chains', () => {
    for (const who of ['foeBoss', 'foeAlly']) {
      const battle = boss([['foeAlly', dummy({ size: 'small', ac: 13 }), 6, 5]]);
      fighterIn(battle, who).effects.push({ name: 'x', from: 'me', boon: { chained: true } });
      expect(reactionsIn(swing(battle)), who).toEqual([]);
    }
  });

  it('is taken by nobody too large or too small, nor by anybody farther off', () => {
    expect(reactionsIn(swing(boss([['foeOgre', dummy({ size: 'large' }), 6, 5]])))).toEqual([]);
    expect(reactionsIn(swing(boss([['foeRat', dummy({ size: 'tiny' }), 6, 5]])))).toEqual([]);
    expect(reactionsIn(swing(boss([['foeAlly', dummy(), 8, 5]])))).toEqual([]);
  });
});

describe('a burst of ingenuity', () => {
  const save = (who: string, face: number) => {
    const battle = battleOf([
      ['me', monster('5.2.1', 'sphinx-of-wonder'), 1, 1],
      ['friend', dummy(), 3, 1],
      ['foe', dummy(), 4, 1],
    ]);
    const { beat, made } = rollSave(
      battle,
      fighterIn(battle, who),
      'wis',
      12,
      { name: 'x', by: undefined, grave: true },
      rolls([face, 20])
    );
    return { made, beat, used: fighterIn(battle, 'me').used['Burst of Ingenuity'] ?? 0 };
  };

  it('adds two to a save of the sphinx or of a friend that comes off for it, but to none of a foe’s', () => {
    expect(save('friend', 10)).toMatchObject({ made: true, used: 1 });
    expect(save('friend', 9)).toMatchObject({ made: false, used: 0 });
    expect(save('foe', 10)).toMatchObject({ made: false, used: 0 });
  });
});

describe('ink let out about oneself', () => {
  const sea = () => {
    const ground = openGround(COLS, 20);
    return { ...ground, waters: new Map([...ground.cells.keys()].map((cell) => [cell, 60])) };
  };

  it('fills the space an octopus is in as somebody ends a turn beside it, and it swims off', () => {
    const battle = battleOf(
      [
        ['me', dummy(), 4, 5],
        ['foe', monster('5.2.1', 'octopus'), 5, 5],
      ],
      { ground: sea() }
    );
    const octopus = fighterIn(battle, 'foe');
    const beats = endTurn(battle, fighterIn(battle, 'me'), rolls());
    expect(reactionsIn(beats)).toEqual([['foe', 'Ink Cloud']]);
    expect(battle.standing.map(({ spell, cells }) => [spell, cells])).toEqual([['ink-cloud-cube-5', [at(5, 5)]]]);
    expect(feetBetween(battle.ground.grid, octopus, fighterIn(battle, 'me'))).toBe(35);
    expect(octopus.used['Ink Cloud']).toBe(1);
    expect(reactionsIn(endTurn(battle, fighterIn(battle, 'me'), rolls()))).toEqual([]);
  });

  it('stays in with whoever ends a turn farther off than beside it', () => {
    const battle = battleOf(
      [
        ['me', dummy(), 3, 5],
        ['foe', monster('5.2.1', 'octopus'), 5, 5],
      ],
      { ground: sea() }
    );
    expect(reactionsIn(endTurn(battle, fighterIn(battle, 'me'), rolls()))).toEqual([]);
  });

  it('fills the larger space of a giant one as it is harmed, and none out of the water', () => {
    const strikeAt = (wet: boolean) => {
      const battle = battleOf(
        [
          ['me', dummy(), 4, 5],
          ['foe', monster('5.2.1', 'giant-octopus'), 5, 5],
        ],
        wet ? { ground: sea() } : {}
      );
      const me = fighterIn(battle, 'me');
      battle.turn = 'me';
      endTurn(battle, me, rolls());
      expect(battle.standing).toEqual([]);
      const foe = fighterIn(battle, 'foe');
      foe.effects = [{ name: 'x', from: 'me', later: [{ dice: '4', type: 'fire' }], until: 'targetStart' }];
      beginTurn(battle, foe, rolls());
      return battle.standing.map(({ cells }) => cells);
    };
    expect(strikeAt(true)).toEqual([[at(5, 5), at(6, 5), at(5, 6), at(6, 6)]]);
    expect(strikeAt(false)).toEqual([]);
  });
});

describe('going after one that moved', () => {
  const chase = (
    col: number,
    { senses, blocked = () => false }: { senses?: Creature['senses']; blocked?: (cell: number) => boolean } = {},
    unseen = false
  ): { battle: Battle; beats: Beat[]; demon: Fighter } => {
    const demon = monster('5.2.1', 'nalfeshnee');
    const ground = openGround(40, 20);
    ground.cells.forEach((_, cell) => {
      if (blocked(cell)) ground.cells[cell] = GROUND.solid;
    });
    const battle = battleOf(
      [
        ['me', dummy(), 2, 5],
        ['foe', senses ? { ...demon, senses } : demon, col, 5],
      ],
      { ground }
    );
    const me = fighterIn(battle, 'me');
    if (unseen) me.effects.push({ name: 'Invisibility', from: 'me', condition: 'invisible' });
    const beats = walk(battle, me, [5 * 40 + 2, 5 * 40 + 3], 30, rolls());
    return { battle, beats, demon: fighterIn(battle, 'foe') };
  };

  it('comes to within ten feet of whoever ended a move within a hundred and twenty', () => {
    const { battle, beats, demon } = chase(20);
    expect(reactionsIn(beats)).toEqual([['foe', 'Pursuit', 'me']]);
    expect(feetBetween(battle.ground.grid, demon, fighterIn(battle, 'me'))).toBeLessThanOrEqual(10);
  });

  it('stays where it is with that one farther off, or near it already', () => {
    expect(reactionsIn(chase(35).beats)).toEqual([]);
    expect(reactionsIn(chase(5).beats)).toEqual([]);
  });

  it('goes after nobody it does not see, nor where there is no room for it near that one', () => {
    expect(reactionsIn(chase(20, { senses: {} }).beats)).toHaveLength(1);
    expect(reactionsIn(chase(20, { senses: {} }, true).beats)).toEqual([]);
    const isNarrow = (cell: number): boolean => cell % 40 < 8 && Math.floor(cell / 40) !== 5;
    expect(reactionsIn(chase(20, { blocked: isNarrow }).beats)).toEqual([]);
  });
});

describe('a shriek', () => {
  const garden = (edition: RulesEdition, col: number): Battle =>
    battleOf(
      [
        ['me', dummy({ speed: { walk: 100 } }), col, 5],
        ['foe', monster(edition, edition === '5.1' ? 'shrieker' : 'shrieker-fungus'), 15, 5],
        ['foeAlly', dummy(), 16, 5],
      ],
      { edition }
    );

  it('goes up as somebody comes within thirty feet, and is heard three hundred feet off', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const battle = garden(edition, 2);
      const [me, shrieker, ally] = ['me', 'foe', 'foeAlly'].map((id) => fighterIn(battle, id));
      expect(reactionsIn(beginTurn(battle, me, rolls()))).toEqual([]);
      const beats = walk(
        battle,
        me,
        Array.from({ length: 9 }, (_, nth) => at(2 + nth, 5)),
        100,
        rolls()
      );
      expect(reactionsIn(beats)).toEqual([['foe', 'Shriek']]);
      expect([cryingOf(shrieker) !== undefined, hearsCry(battle, ally, shrieker)]).toEqual([true, true]);
      shrieker.dead = true;
      expect(cryingOf(shrieker)).toBeUndefined();
    }
  });

  it('is heard no farther off than three hundred feet', () => {
    const heardAt = (col: number): boolean => {
      const battle = battleOf(
        [
          ['foe', monster('5.1', 'shrieker'), 0, 0],
          ['me', dummy(), col, 0],
        ],
        { edition: '5.1', ground: openGround(80, 1) }
      );
      return hearsCry(battle, fighterIn(battle, 'me'), fighterIn(battle, 'foe'));
    };
    expect([heardAt(60), heardAt(61)]).toEqual([true, false]);
  });

  it('answers the bright light somebody carries as well by the older rules, and that one alone by the newer', () => {
    const cries = (edition: RulesEdition, bright: number): string[][] => {
      const battle = garden(edition, 6);
      const me = fighterIn(battle, 'me');
      me.effects.push({ name: 'Torch', from: 'me', boon: { gleams: { bright, dim: 20 } } });
      return reactionsIn(beginTurn(battle, me, rolls()));
    };
    expect(cries('5.1', 20)).toEqual([['foe', 'Shriek']]);
    expect(cries('5.1', 10)).toEqual([]);
    expect(cries('5.2.1', 20)).toEqual([]);
  });

  it('goes on by the older rules till nobody is near, and for up to four turns more', () => {
    const battle = garden('5.1', 10);
    const [me, shrieker] = [fighterIn(battle, 'me'), fighterIn(battle, 'foe')];
    beginTurn(battle, me, rolls());
    for (let round = 0; round < 6; round++) {
      beginTurn(battle, shrieker, rolls());
      endTurn(battle, shrieker, rolls());
    }
    expect(cryingOf(shrieker)).toMatchObject({ turns: undefined });
    me.at = at(1, 5);
    const left: boolean[] = [];
    for (let round = 0; round < 3; round++) {
      beginTurn(battle, shrieker, rolls([2, 4]));
      endTurn(battle, shrieker, rolls());
      left.push(cryingOf(shrieker) !== undefined);
    }
    expect(left).toEqual([true, false, false]);
  });

  it('lasts a minute by the newer rules', () => {
    const battle = garden('5.2.1', 10);
    beginTurn(battle, fighterIn(battle, 'me'), rolls());
    expect(cryingOf(fighterIn(battle, 'foe'))?.turns).toBe(10);
  });
});

describe('those asked about what they do with a reaction', () => {
  it('is put to whoever plays the one it is of', () => {
    const battle = battleOf([
      ['foe', dummy(), 4, 5],
      ['me', monster('5.2.1', 'goblin-boss'), 5, 5],
      ['friend', dummy({ size: 'small' }), 6, 5],
    ]);
    battle.asking = askingWith((one) => one.id !== 'me', []);
    const [foe, me] = [fighterIn(battle, 'foe'), fighterIn(battle, 'me')];
    let asked: unknown;
    try {
      strike(battle, foe, blowOf(foe, 'Club'), me, rolls());
    } catch (error) {
      asked = error;
    }
    expect(asked).toMatchObject({
      asked: { who: 'me', about: { is: 'aimed', who: 'foe' }, options: [{ name: 'Redirect Attack', who: 'friend' }] },
    });
  });
});
