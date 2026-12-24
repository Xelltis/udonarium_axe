import { type Battle, type Beat, type Fighter, hasBoon, headsLeft, winnerOf } from '@axe/domain/rules5e/battle';
import { saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { bestAim, takeStep, temperOf } from '@axe/domain/rules5e/choose';
import { checkModeOf, speedOf } from '@axe/domain/rules5e/conditions';
import { doByHand, handReach, prospectsOf } from '@axe/domain/rules5e/hand';
import { type DamagePart, FALLEN, grant, heal, hurt } from '@axe/domain/rules5e/harm';
import { restShort } from '@axe/domain/rules5e/resting';
import { type Creature, type DamageKind, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { shield } from '@axe/domain/rules5e/temp-hp';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { usesOf } from '@axe/domain/rules5e/uses';
import { exhaustionOf } from '@axe/domain/rules5e/weariness';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const EDITIONS = ['5.1', '5.2.1'] as const;

/** A monster of the books at (8, 5) with a foe of its own beside it at (7, 5). */
function against(edition: RulesEdition, monster: string, a: Partial<Creature> = {}) {
  const shelf = rulesShelf(edition);
  const battle = battleOf(
    [
      ['a', dummy({ hp: 500, ...a }), 7, 5],
      ['foe', shelf.monster(monster), 8, 5],
    ],
    { edition }
  );
  const all = shelf.monsters;
  battle.bestiary = { all, of: ({ id }) => all.find((one) => one.id === id) };
  return { battle, a: fighterIn(battle, 'a'), foe: fighterIn(battle, 'foe') };
}

/** Deals a creature damage, so much of each kind, all of it at once and by magic. */
function deal(battle: Battle, who: Fighter, dealt: Partial<Record<DamageKind, number>>): Beat[] {
  const parts = Object.entries(dealt).map(([type, amount]): DamagePart => ({ type: type as DamageKind, amount }));
  return hurt(battle, who, parts, { by: 'a', name: 'Blow', magical: true }, rolls());
}

const kinds = (beats: readonly Beat[]): string[] => beats.map(({ is }) => is);

describe('damage a creature lives on', () => {
  it.each(EDITIONS)('does it none, and gives it as many hit points back, up to all it has, %s', (edition) => {
    for (const [monster, kind] of [
      ['clay-golem', 'acid'],
      ['flesh-golem', 'lightning'],
      ['shambling-mound', 'lightning'],
      ['iron-golem', 'fire'],
    ] as const) {
      const { battle, foe } = against(edition, monster);
      foe.hp = foe.maxHp - 12;
      expect(kinds(deal(battle, foe, { [kind]: 10 }))).toEqual(['hurt', 'heal']);
      expect(foe.hp).toBe(foe.maxHp - 2);
      deal(battle, foe, { [kind]: 10 });
      expect(foe.hp).toBe(foe.maxHp);
      expect(kinds(deal(battle, foe, { [kind]: 10 }))).toEqual(['hurt']);
    }
  });

  it('goes with what else a blow deals, and brings nobody back whom that brings down', () => {
    const { battle, foe } = against('5.1', 'clay-golem');
    foe.hp = 50;
    deal(battle, foe, { acid: 5, force: 20 });
    expect(foe.hp).toBe(35);
    deal(battle, foe, { acid: 5, force: 35 });
    expect([foe.hp, foe.dead]).toEqual([0, true]);
  });
});

describe('what damage of a kind does to a creature besides', () => {
  it.each(EDITIONS)('slows a water elemental that is dealt cold till the end of its next turn, %s', (edition) => {
    const { battle, foe } = against(edition, 'water-elemental');
    const speed = speedOf(battle, foe);
    deal(battle, foe, { fire: 5 });
    expect(speedOf(battle, foe)).toBe(speed);
    deal(battle, foe, { cold: 5 });
    deal(battle, foe, { cold: 5 });
    expect(speedOf(battle, foe)).toBe(speed - 20);
    beginTurn(battle, foe, rolls());
    expect(speedOf(battle, foe)).toBe(speed - 20);
    deal(battle, foe, { cold: 5 });
    endTurn(battle, foe, rolls());
    expect(speedOf(battle, foe)).toBe(speed - 20);
    beginTurn(battle, foe, rolls());
    endTurn(battle, foe, rolls());
    expect(speedOf(battle, foe)).toBe(speed);
  });

  it.each(EDITIONS)('has a flesh golem shy from fire in its blows and its checks, and not from less, %s', (edition) => {
    const { battle, foe } = against(edition, 'flesh-golem');
    deal(battle, foe, { force: 5, fire: 0 });
    expect([hasBoon(foe, 'attacksBadly'), checkModeOf(battle, foe, 'str')]).toEqual([false, 'plain']);
    deal(battle, foe, { fire: 5 });
    expect([hasBoon(foe, 'attacksBadly'), checkModeOf(battle, foe, 'str')]).toEqual([true, 'disadvantage']);
  });
});

describe('a boar that will not fall', () => {
  it('keeps a hit point against seven damage at the most that would bring it down, once till it has rested', () => {
    const { battle, foe } = against('5.1', 'boar');
    foe.hp = 9;
    expect(kinds(deal(battle, foe, { force: 5 }))).toEqual(['hurt']);
    expect(deal(battle, foe, { force: 7 }).slice(1)).toEqual([
      { is: 'endures', who: 'foe', name: 'Relentless', hp: 1 },
    ]);
    expect(foe.hp).toBe(1);
    const tired = structuredClone(foe.used);
    restShort(foe, rolls());
    expect([tired, foe.used.Relentless]).toEqual([{ Relentless: 1 }, undefined]);
    foe.used = tired;
    foe.hp = 1;
    deal(battle, foe, { force: 1 });
    expect(foe.dead).toBe(true);
  });

  it('falls to more than that at once', () => {
    const { battle, foe } = against('5.1', 'boar');
    foe.hp = 1;
    deal(battle, foe, { force: 8 });
    expect(foe.dead).toBe(true);
  });

  it('is kept in its shape by it, who is a boar by another shape', () => {
    const { battle, a, foe } = against('5.1', 'boar');
    foe.form = { id: 'boar', hp: 4, maxHp: 11 };
    foe.effects.push({ name: 'x', from: 'foe', shapes: true });
    foe.hp = foe.maxHp = 40;
    deal(battle, foe, { force: 6 });
    expect([foe.form?.hp, foe.hp]).toEqual([1, 40]);
    expect(a.hp).toBe(500);
  });
});

describe('a swarm', () => {
  it.each(EDITIONS)('regains no hit points and gains no temporary ones, %s', (edition) => {
    const { battle, foe } = against(edition, 'swarm-of-rats');
    foe.hp = 1;
    expect(heal(battle, foe, 5, 'Cure', 'foe')).toEqual([{ is: 'unhealed', who: 'foe', name: 'Swarm' }]);
    grant(battle, foe, { tempHp: '5' }, { by: 'foe', name: 'x' }, rolls());
    expect([foe.hp, foe.tempHp, shield(battle, foe, 5, { name: 'x' })]).toEqual([1, 0, []]);
  });
});

describe('a troll with no hit points left', () => {
  function felled(edition: RulesEdition, dealt: Partial<Record<DamageKind, number>> = { force: 500 }) {
    const at = against(edition, 'troll');
    const beats = deal(at.battle, at.foe, dealt);
    return { ...at, beats };
  }

  it.each(EDITIONS)('lies there, and rises as its turn begins, %s', (edition) => {
    const { battle, foe, beats } = felled(edition);
    expect(kinds(beats)).toEqual(['hurt', 'down']);
    expect([foe.hp, foe.dead, winnerOf(battle)]).toEqual([0, undefined, null]);
    expect(foe.effects.map(({ name }) => name)).toContain(FALLEN);
    deal(battle, foe, { force: 500 });
    expect([foe.dead, foe.failed]).toEqual([undefined, 0]);
    const rising = beginTurn(battle, foe, rolls());
    const back = edition === '5.1' ? 10 : 15;
    expect(rising.filter(({ is }) => is === 'heal')).toEqual([
      { is: 'heal', who: 'foe', by: 'foe', name: 'Regeneration', amount: back, hp: back },
    ]);
    expect([foe.hp, foe.effects.map(({ condition }) => condition)]).toEqual([back, ['prone']]);
    expect(speedOf(battle, foe)).toBeGreaterThan(0);
  });

  it.each(EDITIONS)('dies as its turn begins where fire or acid was dealt to it since its last, %s', (edition) => {
    for (const kind of ['fire', 'acid'] as const) {
      const { battle, foe } = felled(edition);
      deal(battle, foe, { [kind]: 1 });
      expect(foe.dead).toBeUndefined();
      expect(kinds(beginTurn(battle, foe, rolls()))).toEqual(['turn', 'dead']);
      expect([foe.dead, winnerOf(battle)]).toEqual([true, 'party']);
      const burnt = felled(edition, { force: 500, [kind]: 1 });
      beginTurn(burnt.battle, burnt.foe, rolls());
      expect(burnt.foe.dead).toBe(true);
    }
  });

  it('dies then too where something has it regain no hit points', () => {
    const { battle, foe } = felled('5.1');
    foe.effects.push({ name: 'chill-touch', from: 'a', boon: { unhealed: true } });
    expect(kinds(beginTurn(battle, foe, rolls()))).toEqual(['turn', 'unhealed', 'dead']);
  });

  it('may be struck at by hand yet, as nobody else may who lies there', () => {
    const { battle, a, foe } = felled('5.1');
    const prey = (): string[] => prospectsOf(battle, a, 'action/blow/Club', handReach(battle, a)).map(({ who }) => who);
    expect(prey()).toEqual(['foe']);
    expect(doByHand(battle, a, { key: 'action/blow/Club', targets: ['foe'] }, rolls())).not.toBeNull();
    foe.creature = dummy();
    a.spent.action = false;
    expect(prey()).toEqual([]);
  });

  it('is burnt by whoever has fire and chooses for itself, and let lie by whoever has none', () => {
    const club = (type: DamageKind) =>
      dummy({
        hp: 500,
        actions: [
          {
            name: 'Brand',
            text: '',
            kind: 'attack',
            to: 'melee',
            bonus: 5,
            reach: 5,
            hit: { damage: [{ dice: '1d6', type }] },
          },
        ],
      });
    const worth = (type: DamageKind, before?: DamageKind): number => {
      const { battle, a, foe } = felled('5.1');
      a.creature = club(type);
      if (before) deal(battle, foe, { [before]: 1 });
      const use = usesOf(battle, a, 'action').find(({ action }) => action.name === 'Brand')!;
      return bestAim(battle, a, use, temperOf(a)).worth;
    };
    expect(worth('fire')).toBeGreaterThan(5);
    expect([worth('bludgeoning'), worth('fire', 'acid')]).toEqual([0, 0]);
    const { battle, a, foe } = felled('5.1');
    a.creature = club('fire');
    expect(kinds(takeStep(battle, a, rolls([15, 20])) ?? [])).toContain('hurt');
    expect(foe.hurtBy).toContain('fire');
  });
});

describe('the heads of a hydra', () => {
  it.each(EDITIONS)('fall one at the most in a turn, to twenty-five damage dealt in it in all, %s', (edition) => {
    const { battle, a, foe } = against(edition, 'hydra');
    beginTurn(battle, a, rolls());
    deal(battle, foe, { force: 24 });
    expect(headsLeft(foe)).toBe(5);
    expect(deal(battle, foe, { force: 1 }).slice(1)).toEqual([{ is: 'headLost', who: 'foe', count: 1, left: 4 }]);
    deal(battle, foe, { force: 30 });
    expect(headsLeft(foe)).toBe(4);
    endTurn(battle, a, rolls());
    deal(battle, foe, { force: 24 });
    beginTurn(battle, a, rolls());
    deal(battle, foe, { force: 24 });
    expect(headsLeft(foe)).toBe(4);
  });

  it.each(EDITIONS)('grow two for each that fell as its turn ends, which heals it, %s', (edition) => {
    const { battle, foe } = against(edition, 'hydra');
    foe.hp = foe.maxHp;
    deal(battle, foe, { force: 25 });
    foe.harmed = undefined;
    deal(battle, foe, { force: 25 });
    expect(headsLeft(foe)).toBe(3);
    const { hp } = foe;
    beginTurn(battle, foe, rolls());
    const beats = endTurn(battle, foe, rolls());
    expect(beats[0]).toEqual({ is: 'headsGrown', who: 'foe', count: 4, left: 7 });
    expect([headsLeft(foe), foe.hp - hp]).toEqual([7, edition === '5.1' ? 40 : 20]);
    expect(endTurn(battle, foe, rolls())).toEqual([]);
  });

  it('grow none where fire was dealt to it since its last turn, and none of those later', () => {
    const { battle, foe } = against('5.1', 'hydra');
    deal(battle, foe, { fire: 1 });
    deal(battle, foe, { force: 25 });
    beginTurn(battle, foe, rolls());
    endTurn(battle, foe, rolls());
    expect(headsLeft(foe)).toBe(4);
    endTurn(battle, foe, rolls());
    expect(headsLeft(foe)).toBe(4);
    deal(battle, foe, { force: 25 });
    deal(battle, foe, { fire: 1 });
    endTurn(battle, foe, rolls());
    expect(headsLeft(foe)).toBe(3);
  });

  it('are the end of it with the last', () => {
    const { battle, foe } = against('5.2.1', 'hydra');
    foe.heads = { of: 'hydra', left: 1, lost: 0 };
    expect(kinds(deal(battle, foe, { force: 25 }))).toEqual(['hurt', 'headLost', 'dead']);
  });

  it('bite once each, and ward it by the older rules while it has more than one', () => {
    const { battle, foe } = against('5.1', 'hydra');
    battle.turn = 'foe';
    const bites = () => usesOf(battle, foe, 'action').find(({ action }) => action.kind === 'multi')?.steps?.[0].times;
    const mode = () => saveOddsOf(battle, foe, 'wis', { name: 'x', by: 'a', brings: ['frightened'] }).mode;
    expect([bites(), mode()]).toEqual([5, 'advantage']);
    foe.heads = { of: 'hydra', left: 2, lost: 0 };
    expect([bites(), mode()]).toEqual([2, 'advantage']);
    foe.heads.left = 1;
    expect([bites(), mode()]).toEqual([1, 'plain']);
    foe.heads.of = 'ettin';
    expect(headsLeft(foe)).toBe(5);
  });
});

describe('the limbs of a troll', () => {
  function cut(dealt: Partial<Record<DamageKind, number>>, hp = 40) {
    const at = against('5.2.1', 'troll');
    at.foe.hp = hp;
    beginTurn(at.battle, at.a, rolls());
    deal(at.battle, at.foe, dealt);
    return { ...at, beats: endTurn(at.battle, at.a, rolls()) };
  }

  it('are cut off as a turn ends in which it was dealt fifteen slashing damage, bloodied', () => {
    const { battle, foe, beats } = cut({ slashing: 15 });
    expect(kinds(beats)).toEqual(['limbLost', 'condition', 'summon']);
    const limb = battle.fighters[2];
    expect([limb.creature.id, limb.side, limb.initiative]).toEqual(['troll-limb', 'foes', foe.initiative - 0.05]);
    expect(exhaustionOf(foe)).toBe(1);
    expect(foe.harmed).toBeUndefined();
  });

  it('are not for less, for another kind, nor for one that is not bloodied', () => {
    for (const { battle, foe } of [cut({ slashing: 14 }), cut({ piercing: 30 }), cut({ slashing: 15 }, 94)]) {
      expect([battle.fighters.length, exhaustionOf(foe)]).toEqual([2, 0]);
    }
  });

  it('are cut off it where it lies too, and grow again as it regains hit points', () => {
    const { battle, foe } = cut({ slashing: 45 });
    expect([foe.hp, battle.fighters.length, exhaustionOf(foe)]).toEqual([0, 3, 1]);
    const beats = beginTurn(battle, foe, rolls());
    expect(beats.find(({ is }) => is === 'limbsGrown')).toEqual({ is: 'limbsGrown', who: 'foe', count: 1 });
    expect([foe.hp, exhaustionOf(foe)]).toEqual([15, 0]);
  });

  it('are four at the most', () => {
    const { battle, a, foe } = cut({ slashing: 15 });
    for (let turn = 0; turn < 5; turn++) {
      deal(battle, foe, { slashing: 15 });
      endTurn(battle, a, rolls());
    }
    expect([exhaustionOf(foe), battle.fighters.length]).toEqual([4, 6]);
  });
});
