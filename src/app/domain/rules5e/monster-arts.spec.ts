import { chanceOfCheck } from '@axe/domain/rules5e/ability-checks';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { type BattleGround, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { chanceToHit, chanceToSave, rollSave } from '@axe/domain/rules5e/battle-rolls';
import { takeLegendary, takeStep } from '@axe/domain/rules5e/choose';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { doByHand, handReach, handUsesOf, prospectsOf } from '@axe/domain/rules5e/hand';
import { bring, die } from '@axe/domain/rules5e/harm';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const COLS = 20;
const at = (col: number, row: number): number => row * COLS + col;

type Placed = Parameters<typeof battleOf>[0][number];

const monster = (id: string, edition: RulesEdition = '5.1'): Creature => rulesShelf(edition).monster(id)!;

function fight(
  me: Creature,
  more: Placed[],
  edition: RulesEdition = '5.1',
  ground: BattleGround = openGround(COLS, 20)
): Battle {
  return battleOf([['me', me, 4, 5], ...more], { edition, ground });
}

const me = (battle: Battle): Fighter => fighterIn(battle, 'me');
const isReady = (battle: Battle, key: string): boolean =>
  handUsesOf(battle, me(battle)).find((use) => use.key === key)?.isReady === true;
const whomFor = (battle: Battle, key: string): string[] =>
  prospectsOf(battle, me(battle), key, handReach(battle, me(battle))).map(({ who }) => who);
const does = (battle: Battle, key: string, targets: string[] = [], draw = rolls()): Beat[] =>
  doByHand(battle, me(battle), { key, targets }, draw) ?? [];
const named = (beats: readonly Beat[], is: Beat['is']): Beat[] => beats.filter((beat) => beat.is === is);

/** A creature with only one of its legendary actions, so that it takes that one. */
const alone = (creature: Creature, name: string): Creature => ({
  ...creature,
  legendary: creature.legendary?.filter((one) => one.name === name),
});

describe('spells cast by a legendary action', () => {
  it('are a cantrip of a lich, out of no slot, for one of its three', () => {
    const battle = fight(alone(monster('lich'), 'Cantrip'), [['foe', dummy({ hp: 90 }), 12, 5]]);
    battle.turn = 'foe';
    const beats = takeLegendary(battle, me(battle), rolls([15, 20]));
    expect(beats[0]).toMatchObject({ is: 'use', who: 'me', as: 'legendary', spell: 'ray-of-frost', targets: ['foe'] });
    expect(fighterIn(battle, 'foe').hp).toBeLessThan(90);
    expect([me(battle).legendaryUsed, Object.keys(me(battle).used).filter((key) => key.startsWith('slot'))]).toEqual([
      1,
      [],
    ]);
  });

  it('are any a sphinx has ready, out of the slots it casts them all from, for all three', () => {
    const battle = fight(alone(monster('androsphinx'), 'Cast a Spell'), [['foe', dummy({ hp: 90 }), 12, 5]]);
    battle.turn = 'foe';
    const offered = usesOf(battle, me(battle), 'legendary').map(({ cast }) => cast?.spell.id);
    expect(offered).toEqual(expect.arrayContaining(['sacred-flame', 'command', 'banishment', 'flame-strike']));
    const [told] = takeLegendary(battle, me(battle), rolls());
    const { spell, slot } = told as Beat & { is: 'use' };
    expect(['banishment', 'flame-strike', 'command']).toContain(spell);
    expect([me(battle).legendaryUsed, me(battle).used[`slot:${slot}`]]).toEqual([3, 1]);
    expect(usesOf(battle, me(battle), 'legendary')).toEqual([]);
    me(battle).legendaryUsed = 0;
    Object.assign(me(battle).used, { 'slot:5': 2, 'slot:6': 1 });
    expect(usesOf(battle, me(battle), 'legendary').map(({ cast }) => cast?.spell.id)).not.toContain('flame-strike');
  });

  it('are none that answer something with a reaction', () => {
    const battle = fight(monster('gynosphinx'), [['foe', dummy(), 12, 5]]);
    expect(usesOf(battle, me(battle), 'legendary').map(({ cast }) => cast?.spell.id)).not.toContain('shield');
  });
});

describe('the sight a sprite has of a heart', () => {
  const KEY = 'action/deed/Heart Sight';
  const learnt = (beats: readonly Beat[]): unknown[] =>
    named(beats, 'reads').map((beat) => (beat as Beat & { is: 'reads' }).alignment);

  it('tells how one it touches feels by the older rules, and its alignment where the save fails', () => {
    for (const [face, told] of [
      [3, ['chaotic evil']],
      [18, [undefined]],
    ] as const) {
      const battle = fight(monster('sprite'), [['foe', dummy({ alignment: 'chaotic evil' }), 5, 5]]);
      expect([face, learnt(does(battle, KEY, ['foe'], rolls([face, 20])))]).toEqual([face, told]);
    }
  });

  it('tells nothing by the newer rules but where the save fails', () => {
    for (const [face, told] of [
      [3, ['lawful evil']],
      [18, []],
    ] as const) {
      const battle = fight(monster('sprite', '5.2.1'), [['foe', dummy({ alignment: 'lawful evil' }), 5, 5]], '5.2.1');
      expect([face, learnt(does(battle, KEY, ['foe'], rolls([face, 20])))]).toEqual([face, told]);
    }
  });

  it('always knows a fiend, a celestial and one of the undead for what they are', () => {
    for (const type of ['fiend', 'celestial', 'undead'] as const) {
      const battle = fight(monster('sprite'), [['foe', dummy({ type }), 5, 5]]);
      const beats = does(battle, KEY, ['foe'], rolls([20, 20]));
      expect([type, named(beats, 'save').length, learnt(beats).length]).toEqual([type, 0, 1]);
    }
  });

  it('is nothing one left to itself spends its action on', () => {
    const battle = fight(monster('sprite'), [['foe', dummy(), 5, 5]]);
    const beats = [takeStep(battle, me(battle), rolls()), takeStep(battle, me(battle), rolls())].flatMap(
      (one) => one ?? []
    );
    expect(named(beats, 'reads')).toEqual([]);
  });
});

describe('a knight that leads', () => {
  const KEY = 'action/deed/Leadership';
  const led = (over: Partial<Creature> = {}, col = 6): Battle => {
    const battle = fight(monster('knight'), [
      ['pal', dummy({ tongues: ['common'], ...over }), col, 5],
      ['foe', dummy({ tongues: ['common'], hp: 200 }), 15, 5],
    ]);
    does(battle, KEY);
    return battle;
  };
  const odds = (battle: Battle, id: string): number[] => {
    const one = fighterIn(battle, id);
    return [
      chanceToHit(battle, one, 0, 15, 'plain'),
      chanceToSave(battle, one, 'wis', 15, { name: '', by: undefined }),
      chanceOfCheck(battle, one, { ability: 'wis' }, 15),
    ].map((one) => Math.round(one * 1000));
  };

  it('adds a die to the attacks and saves of its own near it, and to nobody else’s', () => {
    const battle = led();
    const [hits, saves, checks] = odds(battle, 'pal');
    expect(hits).toBeGreaterThan(300);
    expect([saves > 300, checks]).toEqual([true, 300]);
    expect(odds(battle, 'foe')).toEqual([300, 300, 300]);
    const plain = led();
    die(plain, me(plain), rolls());
    expect(odds(battle, 'me').map((one, i) => one - odds(plain, 'me')[i])).toEqual([0, 0, 0]);
  });

  it('rolls that die, and shows it', () => {
    const battle = led();
    const { beat } = rollSave(
      battle,
      fighterIn(battle, 'pal'),
      'wis',
      15,
      { name: 'x', by: undefined },
      rolls([10, 20], [3, 4])
    );
    expect(beat).toMatchObject({ roll: { total: 13, boons: [{ sides: 4, faces: [3] }] } });
  });

  it('does so for one within thirty feet that hears and understands it, as long as it is up', () => {
    expect(odds(led({}, 11), 'pal')).toEqual([300, 300, 300]);
    expect(odds(led({ tongues: ['orc'] }), 'pal')).toEqual([300, 300, 300]);
    const near = led();
    fighterIn(near, 'foe').at = at(7, 5);
    expect(odds(near, 'foe')[1]).toBe(300);
    const deaf = led();
    bring(deaf, fighterIn(deaf, 'pal'), { is: 'deafened' }, { name: 'x', by: 'foe' });
    expect(odds(deaf, 'pal')).toEqual([300, 300, 300]);
    const stunned = led();
    bring(stunned, me(stunned), { is: 'stunned' }, { name: 'x', by: 'foe' });
    settleStanding(stunned, rolls());
    expect(odds(stunned, 'pal')).toEqual([300, 300, 300]);
    const unseen = led();
    bring(unseen, fighterIn(unseen, 'pal'), { is: 'invisible' }, { name: 'x', by: 'pal' });
    expect(odds(unseen, 'pal')[1]).toBe(300);
  });

  it('is done once a day, by one left to itself with others by it to lead', () => {
    const battle = led();
    beginTurn(battle, me(battle), rolls());
    expect(isReady(battle, KEY)).toBe(false);
    const pals: Placed[] = [6, 7, 8, 9].map((col) => [`pal${col}`, dummy({ tongues: ['common'] }), col, 6]);
    const alike = fight(monster('knight'), [...pals, ['foe', dummy({ hp: 200 }), 18, 5]]);
    const beats = takeStep(alike, me(alike), rolls()) ?? [];
    expect(named(beats, 'use')).toMatchObject([{ name: 'Leadership' }]);
  });
});

describe('a doppelganger that reads thoughts', () => {
  const KEY = 'action/deed/Read Thoughts';
  const odds = (battle: Battle, skill: string, whom = 'foe'): number =>
    Math.round(chanceOfCheck(battle, me(battle), { ability: 'cha', plus: 0, skill, at: whom }, 11) * 100);

  it('gets the better of that one by four skills, with no save, as long as it concentrates', () => {
    const battle = fight(monster('doppelganger'), [
      ['foe', dummy(), 9, 5],
      ['foe2', dummy(), 9, 7],
    ]);
    const beats = does(battle, KEY, ['foe']);
    expect([named(beats, 'save'), me(battle).holding]).toEqual([[], 'Read Thoughts']);
    expect(
      ['insight', 'deception', 'intimidation', 'persuasion', 'stealth'].map((skill) => odds(battle, skill))
    ).toEqual([75, 75, 75, 75, 50]);
    expect(odds(battle, 'deception', 'foe2')).toBe(50);
    expect(
      chanceOfCheck(battle, fighterIn(battle, 'foe2'), { ability: 'cha', plus: 0, skill: 'deception', at: 'foe' }, 11)
    ).toBe(0.5);
    fighterIn(battle, 'foe').at = at(18, 5);
    settleStanding(battle, rolls());
    expect([odds(battle, 'deception'), me(battle).holding]).toEqual([50, undefined]);
  });

  it('does so past a shut door, but through no wall', () => {
    const cells = (kind: number): BattleGround => {
      const open = openGround(COLS, 20);
      const between = open.cells.map((cell, index) => (index % COLS === 7 ? cell | kind : cell));
      return { ...open, cells: between };
    };
    const behind = (kind: number): Battle =>
      fight(monster('doppelganger'), [['foe', dummy(), 9, 5]], '5.1', cells(kind));
    expect(whomFor(behind(GROUND.door | GROUND.opaque), KEY)).toEqual(['foe']);
    expect(whomFor(behind(GROUND.solid | GROUND.opaque), KEY)).toEqual([]);
  });
});

describe('the wall of ice of an ice devil', () => {
  const raised = (): { battle: Battle; beats: Beat[] } => {
    const battle = fight(monster('ice-devil'), [
      ['foe', dummy({ hp: 200 }), 12, 5],
      ['foe2', dummy({ hp: 200 }), 12, 7],
    ]);
    const use = usesOf(battle, me(battle), 'action').find(({ cast }) => cast?.way === 'line')!;
    const beats = perform(
      battle,
      me(battle),
      use,
      { wall: { points: [at(12, 4), at(12, 9)] } },
      rolls([1, 20], ...Array<[number, number]>(10).fill([3, 6]), [20, 20])
    );
    return { battle, beats };
  };
  const standing = (battle: Battle): boolean => battle.standing.some(({ spell }) => spell === 'ice-devil-wall');

  it('pushes those it cuts out of it, harms them, and stands thirty feet long in three sections', () => {
    const { battle, beats } = raised();
    expect(named(beats, 'save')).toMatchObject([
      { who: 'foe', ability: 'dex', dc: 17, made: false },
      { who: 'foe2', made: true },
    ]);
    const [whole, half] = ['foe', 'foe2'].map((id) => 200 - fighterIn(battle, id).hp);
    expect([whole > 9, half]).toEqual([true, Math.floor(whole / 2)]);
    expect(fighterIn(battle, 'foe').at % COLS).not.toBe(12);
    expect(battle.standing[0]).toMatchObject({ turns: 10, wall: { sections: [{ hp: 30 }, { hp: 30 }, { hp: 30 }] } });
    expect(me(battle).holding).toBeUndefined();
  });

  it('is gone as the devil is incapacitated or dies', () => {
    const { battle } = raised();
    expect(standing(battle)).toBe(true);
    bring(battle, me(battle), { is: 'stunned' }, { name: 'x', by: 'foe' });
    settleStanding(battle, rolls());
    expect(standing(battle)).toBe(false);
    const slain = raised().battle;
    die(slain, me(slain), rolls());
    expect(standing(slain)).toBe(false);
  });

  it('is raised by a devil left to itself through as many of its foes as it can', () => {
    const near: Placed[] = [4, 5, 8, 9].map((row) => [`foe${row}`, dummy({ hp: 200 }), 13, row]);
    const battle = fight(monster('ice-devil'), near);
    const beats = [1, 2].flatMap(() => takeStep(battle, me(battle), rolls()) ?? []);
    expect(named(beats, 'use')).toMatchObject([{ spell: 'ice-devil-wall' }]);
    expect(named(beats, 'save').map((beat) => (beat as { who: string }).who)).toEqual(['foe4', 'foe5', 'foe8', 'foe9']);
  });
});

describe('a hag in another’s looks', () => {
  const KEY = 'action/deed/Illusory Appearance';

  it('frightens nobody with its true form till it lets go of them with its bonus action', () => {
    const battle = fight(monster('sea-hag'), [['foe', dummy(), 6, 5]]);
    const foe = fighterIn(battle, 'foe');
    does(battle, KEY);
    expect(named(beginTurn(battle, foe, rolls([1, 20])), 'save')).toEqual([]);
    beginTurn(battle, me(battle), rolls());
    does(battle, 'bonus/deed/Illusory Appearance');
    foe.effects.push({ name: 'x', from: 'foe', boon: { stares: true } });
    beginTurn(battle, foe, rolls([1, 20]));
    expect(hasCondition(foe, 'frightened')).toBe(true);
  });

  it('has nothing to let go of otherwise', () => {
    expect(isReady(fight(monster('green-hag'), [['foe', dummy(), 6, 5]]), 'bonus/deed/Illusory Appearance')).toBe(
      false
    );
  });
});
