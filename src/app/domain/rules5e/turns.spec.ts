import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { conditionsOf, feetLeft, hasCondition, speedOf } from '@axe/domain/rules5e/conditions';
import { MITHRAL } from '@axe/domain/rules5e/gear-kit';
import { bring, grant } from '@axe/domain/rules5e/harm';
import { rollToHide } from '@axe/domain/rules5e/hiding';
import type { ArmourName, CreatureAction } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { doPlain, perform, standUp, usesOf } from '@axe/domain/rules5e/uses';
import { walk } from '@axe/domain/rules5e/walking';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

function told<K extends Beat['is']>(beats: Beat[], is: K): Extract<Beat, { is: K }>[] {
  return beats.filter((beat): beat is Extract<Beat, { is: K }> => beat.is === is);
}

function roundOf(battle: Battle, id: string, draw = rolls()): Beat[] {
  const fighter = fighterIn(battle, id);
  return [...beginTurn(battle, fighter, draw), ...endTurn(battle, fighter, draw)];
}

/** Cells along the top row but one, from a column to another. */
function along(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, at) => 20 + from + at);
}

describe('a walk', () => {
  it('draws a blow from an enemy whose reach is left, once', () => {
    const battle = battleOf([
      ['a', dummy(), 1, 1],
      ['foe', dummy(), 2, 2],
    ]);
    const beats = walk(battle, fighterIn(battle, 'a'), along(1, 5), 30, rolls([15, 20], [3, 6]));
    expect(told(beats, 'attack')).toHaveLength(1);
    expect(told(beats, 'walk').map((one) => one.way)).toEqual([
      [21, 22, 23],
      [23, 24, 25],
    ]);
    expect(fighterIn(battle, 'foe').reacted).toBe(true);
    expect(fighterIn(battle, 'a').spent.feet).toBe(20);
  });

  it('draws none from one slipped away from', () => {
    const battle = battleOf([
      ['a', dummy(), 1, 1],
      ['foe', dummy(), 2, 2],
    ]);
    doPlain(battle, fighterIn(battle, 'a'), 'slip', 'action', rolls());
    expect(told(walk(battle, fighterIn(battle, 'a'), along(1, 5), 30, rolls()), 'attack')).toEqual([]);
  });

  it('stops where the one walking is felled', () => {
    const battle = battleOf([
      ['a', dummy({ hp: 3 }), 1, 1],
      ['foe', dummy(), 2, 2],
    ]);
    walk(battle, fighterIn(battle, 'a'), along(1, 5), 30, rolls([19, 20], [6, 6]));
    expect(fighterIn(battle, 'a').at).toBe(23);
  });

  it('goes no further than the feet there are, and never stops on somebody', () => {
    const battle = battleOf([
      ['a', dummy(), 1, 1],
      ['b', dummy(), 4, 1],
    ]);
    walk(battle, fighterIn(battle, 'a'), along(1, 8), 15, rolls());
    expect(fighterIn(battle, 'a').at).toBe(23);
  });

  it('opens a door it walks into, so that what is behind it is seen', () => {
    const ground = openGround(20, 20);
    ground.cells[23] = GROUND.door | GROUND.opaque;
    const battle = battleOf([['a', dummy(), 1, 1]], { ground });
    const beats = walk(battle, fighterIn(battle, 'a'), along(1, 5), 30, rolls());
    expect(told(beats, 'open')).toEqual([{ is: 'open', who: 'a', cell: 23 }]);
    expect(battle.ground.cells[23]).toBe(0);
    expect(ground.cells[23]).not.toBe(0);
  });

  it('remembers how far it ran straight, for a blow that is harder for it', () => {
    const battle = battleOf([['a', dummy(), 1, 1]]);
    walk(battle, fighterIn(battle, 'a'), [21, 41, 42, 43, 44], 30, rolls());
    expect(fighterIn(battle, 'a').spent.run).toBe(15);
  });
});

describe('the bounds of a turn', () => {
  it('gives back the reaction and the feet, and takes the guard down', () => {
    const battle = battleOf([['a', dummy(), 1, 1]]);
    const a = fighterIn(battle, 'a');
    a.reacted = true;
    a.dodging = true;
    a.spent = { feet: 30, dashed: 0, walks: 2, action: true };
    beginTurn(battle, a, rolls());
    expect([a.reacted, a.dodging, a.spent.action, feetLeft(battle, a)]).toEqual([undefined, undefined, undefined, 30]);
  });

  it('ends a condition at the save that shakes it off', () => {
    const battle = battleOf([
      ['a', dummy(), 1, 1],
      ['foe', dummy(), 5, 1],
    ]);
    const a = fighterIn(battle, 'a');
    const from = { name: 'hold-person', by: 'foe', save: { ability: 'wis' as const, dc: 13 }, turns: 10 };
    bring(battle, a, { is: 'paralyzed', until: 'spell', saveEnds: true }, from);
    roundOf(battle, 'a', rolls([5, 20]));
    expect(hasCondition(a, 'paralyzed')).toBe(true);
    roundOf(battle, 'a', rolls([14, 20]));
    expect(hasCondition(a, 'paralyzed')).toBe(false);
  });

  it('turns to stone on the second failure what the first only held', () => {
    const battle = battleOf([
      ['a', dummy(), 1, 1],
      ['foe', dummy(), 5, 1],
    ]);
    const a = fighterIn(battle, 'a');
    const from = { name: 'Gaze', by: 'foe', save: { ability: 'con' as const, dc: 13 } };
    bring(battle, a, { is: 'restrained' }, from, { worse: { conditions: [{ is: 'petrified' }] } });
    roundOf(battle, 'a', rolls([5, 20]));
    expect(conditionsOf(a)).toEqual(['petrified']);
  });

  it('lets what lasts until the end of the next turn last through the end of this one', () => {
    const battle = battleOf([
      ['a', dummy(), 1, 1],
      ['foe', dummy(), 5, 1],
    ]);
    const a = fighterIn(battle, 'a');
    battle.turn = 'foe';
    bring(battle, a, { is: 'poisoned', until: 'sourceEnd' }, { name: 'Dart', by: 'foe' });
    endTurn(battle, fighterIn(battle, 'foe'), rolls());
    expect(hasCondition(a, 'poisoned')).toBe(true);
    roundOf(battle, 'foe');
    expect(hasCondition(a, 'poisoned')).toBe(false);
  });

  it('counts a spell down by the turns of whoever cast it', () => {
    const battle = battleOf([['a', dummy(), 1, 1]]);
    const a = fighterIn(battle, 'a');
    battle.turn = 'a';
    grant(battle, a, { ac: 2 }, { name: 'shield-of-faith', by: 'a', turns: 2 }, rolls());
    endTurn(battle, a, rolls());
    roundOf(battle, 'a');
    expect(a.effects).toHaveLength(1);
    roundOf(battle, 'a');
    expect(a.effects).toEqual([]);
  });

  it('closes the wounds of what heals by itself, but not after fire', () => {
    const trait = {
      name: 'Regeneration',
      text: '',
      does: 'regeneration' as const,
      heals: 10,
      stoppedBy: ['fire' as const],
    };
    const battle = battleOf([['foe', dummy({ hp: 50, traits: [trait] }), 1, 1]]);
    const foe = fighterIn(battle, 'foe');
    foe.hp = 20;
    beginTurn(battle, foe, rolls());
    expect(foe.hp).toBe(30);
    foe.hurtBy = ['fire'];
    beginTurn(battle, foe, rolls());
    expect(foe.hp).toBe(30);
    beginTurn(battle, foe, rolls());
    expect(foe.hp).toBe(40);
  });

  it('brings a breath back on a good enough die', () => {
    const breath: CreatureAction = {
      kind: 'save',
      name: 'Breath',
      text: '',
      recharge: 5,
      save: 'dex',
      dc: 12,
      fail: { damage: [{ dice: '2d6', type: 'fire' }] },
      area: { shape: 'cone', size: 15 },
    };
    const battle = battleOf([['foe', dummy({ actions: [breath] }), 1, 1]]);
    const foe = fighterIn(battle, 'foe');
    perform(battle, foe, usesOf(battle, foe, 'action')[0], { at: 25 }, rolls());
    const breathes = (): boolean => usesOf(battle, foe, 'action').some(({ action }) => action.name === 'Breath');
    beginTurn(battle, foe, rolls([4, 6]));
    expect(breathes()).toBe(false);
    beginTurn(battle, foe, rolls([5, 6]));
    expect(breathes()).toBe(true);
  });

  it('asks whoever begins a turn near a stench to bear it', () => {
    const stench = {
      name: 'Stench',
      text: '',
      does: 'aura' as const,
      save: 'con' as const,
      dc: 12,
      fail: { conditions: [{ is: 'poisoned' as const, until: 'targetStart' as const }] },
      area: { shape: 'emanation' as const, size: 5 },
    };
    const battle = battleOf([
      ['a', dummy(), 1, 1],
      ['foe', dummy({ traits: [stench] }), 2, 1],
    ]);
    beginTurn(battle, fighterIn(battle, 'a'), rolls([2, 20]));
    expect(hasCondition(fighterIn(battle, 'a'), 'poisoned')).toBe(true);
    fighterIn(battle, 'a').at = 200;
    beginTurn(battle, fighterIn(battle, 'a'), rolls());
    expect(hasCondition(fighterIn(battle, 'a'), 'poisoned')).toBe(false);
  });
});

describe('what a turn is spent on', () => {
  const twice: CreatureAction = { kind: 'multi', name: 'Multiattack', text: '', steps: [{ times: 2, of: ['Club'] }] };

  it('strikes the blows of an attack of several one at a time, and then has no action left', () => {
    const battle = battleOf([
      ['a', dummy({ actions: [twice, ...(dummy().actions ?? [])] }), 1, 1],
      ['foe', dummy({ hp: 99 }), 2, 1],
    ]);
    const a = fighterIn(battle, 'a');
    const own = (): string[] =>
      usesOf(battle, a, 'action').flatMap(({ action }) => (action.anybodys ? [] : [action.name]));
    expect(own()).toEqual(['Multiattack', 'Club']);
    perform(battle, a, usesOf(battle, a, 'action')[0], {}, rolls());
    for (let at = 0; at < 2; at++) {
      expect(own()).toEqual(['Club']);
      perform(battle, a, usesOf(battle, a, 'action')[0], { targets: ['foe'] }, rolls());
    }
    expect(usesOf(battle, a, 'action')).toEqual([]);
  });

  it('has no uses for one who cannot act', () => {
    const battle = battleOf([['a', dummy(), 1, 1]]);
    bring(battle, fighterIn(battle, 'a'), { is: 'stunned' }, { name: 'x', by: 'foe' });
    expect(usesOf(battle, fighterIn(battle, 'a'), 'action')).toEqual([]);
  });

  it('gets up for half its speed, and not without it', () => {
    const battle = battleOf([['a', dummy(), 1, 1]]);
    const a = fighterIn(battle, 'a');
    bring(battle, a, { is: 'prone' }, { name: 'trip', by: 'foe' });
    a.spent.feet = 20;
    expect(standUp(battle, a)).toEqual([]);
    a.spent.feet = 0;
    standUp(battle, a);
    expect([hasCondition(a, 'prone'), feetLeft(battle, a)]).toEqual([false, 15]);
  });

  it('runs as far again by dashing, and nowhere while held', () => {
    const battle = battleOf([['a', dummy(), 1, 1]]);
    const a = fighterIn(battle, 'a');
    doPlain(battle, a, 'dash', 'action', rolls());
    expect(feetLeft(battle, a)).toBe(60);
    bring(battle, a, { is: 'grappled', escape: 12 }, { name: 'Tentacle', by: 'foe' });
    expect([speedOf(battle, a), feetLeft(battle, a)]).toEqual([0, 0]);
  });

  it('breaks loose of a hold with its action', () => {
    const battle = battleOf([
      ['a', dummy(), 1, 1],
      ['foe', dummy(), 2, 1],
    ]);
    const a = fighterIn(battle, 'a');
    bring(battle, a, { is: 'grappled', escape: 12 }, { name: 'Tentacle', by: 'foe' });
    doPlain(battle, a, 'escape', 'action', rolls([11, 20]));
    expect(hasCondition(a, 'grappled')).toBe(true);
    a.spent.action = undefined;
    doPlain(battle, a, 'escape', 'action', rolls([12, 20]));
    expect(hasCondition(a, 'grappled')).toBe(false);
  });

  it('breaks loose and goes unseen the worse while poisoned, or afraid of one it sees', () => {
    const battle = battleOf([
      ['a', dummy({ skills: { stealth: 3 } }), 1, 1],
      ['foe', dummy(), 2, 1],
    ]);
    const a = fighterIn(battle, 'a');
    bring(battle, a, { is: 'grappled', escape: 12 }, { name: 'Tentacle', by: 'foe' });
    a.effects.push({ name: 'venom', from: 'foe', condition: 'poisoned' });
    doPlain(battle, a, 'escape', 'action', rolls([15, 20], [4, 20]));
    expect(hasCondition(a, 'grappled')).toBe(true);
    const hide = () => rollToHide(battle, a, rolls([15, 20], [4, 20]));
    expect(hide()).toMatchObject({ faces: [15, 4], mode: 'disadvantage', total: 7 });
    a.effects = [{ name: 'Fear', from: 'foe', condition: 'frightened' }];
    expect(hide()).toMatchObject({ mode: 'disadvantage' });
    fighterIn(battle, 'foe').hp = 0;
    expect(hide()).toMatchObject({ mode: 'plain', total: 18 });
  });

  it('rolls twice for the worse to go unseen in armour that clanks', () => {
    const hidden = (wears?: ArmourName, tags?: string[]) => {
      const battle = battleOf([['a', dummy({ wears, tags, skills: { stealth: 3 } }), 1, 1]]);
      return rollToHide(battle, fighterIn(battle, 'a'), rolls([15, 20], [4, 20]));
    };
    for (const quiet of [undefined, 'leather', 'hide', 'chain-shirt', 'breastplate'] as const)
      expect(hidden(quiet), quiet).toMatchObject({ faces: [15], bonus: 3, total: 18 });
    for (const loud of ['padded', 'scale-mail', 'half-plate', 'ring-mail', 'chain-mail', 'splint', 'plate'] as const)
      expect(hidden(loud), loud).toMatchObject({ faces: [15, 4], total: 7 });
    expect(hidden('plate', [MITHRAL])).toMatchObject({ faces: [15], total: 18 });
  });

  it('hides only from those who have no clear line', () => {
    const ground = openGround(20, 20);
    for (let row = 0; row < 20; row++) ground.cells[row * 20 + 3] = GROUND.solid | GROUND.opaque;
    const fighters = [
      ['a', dummy(), 1, 1],
      ['foe', dummy(), 5, 1],
    ] as const;
    const behind = battleOf(fighters, { ground });
    doPlain(behind, fighterIn(behind, 'a'), 'hide', 'action', rolls([15, 20]));
    expect(fighterIn(behind, 'a').hidden).toBe(15);
    const open = battleOf(fighters);
    doPlain(open, fighterIn(open, 'a'), 'hide', 'action', rolls([15, 20]));
    expect(fighterIn(open, 'a').hidden).toBeUndefined();
  });
});
