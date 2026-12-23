import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { takeStep } from '@axe/domain/rules5e/choose';
import { spellOfFeature } from '@axe/domain/rules5e/feature-spells';
import type { Creature, RulesEdition, Spell } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { worthOfTremors } from '@axe/domain/rules5e/trembling';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { type Faced, facing, handDoes, heroOf, offered } from '@axe/testing/rules5e-adventurers';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { dealtTo, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const HIT: [number, number] = [15, 20];
const FAILED: [number, number] = [1, 20];
const MADE: [number, number] = [20, 20];
const ENDS = 'End the Vibrations';
const STILLS = 'Still the Vibrations';
const PALM = 'quivering-palm';

/** A monk at the start of its turn beside a foe, with nothing else to spend its points on after a hit. */
function faced(edition: RulesEdition = '5.2.1', level = 17, foe: Partial<Creature> = {}): Faced {
  const hero = heroOf('monk', level, edition, { people: 'dwarf' });
  const bonus = hero.bonus?.filter(({ name }) => name !== 'Stunning Strike');
  const at = facing({ ...hero, bonus }, edition, foe);
  beginTurn(at.battle, at.me, rolls());
  return at;
}

const pointsOf = ({ me }: Faced): number => me.used['Ki'] ?? 0;
const trembles = (battle: Battle, who = 'foe'): boolean =>
  fighterIn(battle, who).effects.some(({ name }) => name === PALM);

/** Sets the vibrations in somebody with the hit of an unarmed strike at it. */
function sets({ battle, me }: Faced, who = 'foe', draw: Draw = rolls(HIT)): Beat[] {
  const struck = handDoes(battle, me, 'Unarmed Strike', { targets: [who] }, draw);
  return [...struck, ...handDoes(battle, me, PALM)];
}

/** Begins the next turn of the monk. */
function again({ battle, me }: Faced): void {
  me.spent = freshTurn();
  battle.turn = me.id;
  beginTurn(battle, me, rolls());
}

describe('the vibrations a monk sets in one it hits', () => {
  it('take 4 points by the newer rules and 3 by the older, last a day for each level, and do no harm', () => {
    for (const [edition, points] of [
      ['5.2.1', 4],
      ['5.1', 3],
    ] as const) {
      const at = faced(edition);
      const before = pointsOf(at);
      expect(offered(at.battle, at.me, PALM)).toHaveLength(0);
      const beats = sets(at);
      expect(pointsOf(at) - before).toBe(points);
      const effect = at.foe.effects.find(({ name }) => name === PALM);
      expect(effect?.turns).toBe(17 * 14400);
      expect(beats.filter(({ is }) => is === 'hurt')).toHaveLength(1);
    }
  });

  it('are there from level 17 alone, and nothing to end them by while nobody bears any', () => {
    const at = faced('5.2.1', 16);
    handDoes(at.battle, at.me, 'Unarmed Strike', { targets: ['foe'] }, rolls(HIT));
    expect(offered(at.battle, at.me, PALM)).toHaveLength(0);
    const other = faced();
    expect(offered(other.battle, other.me, ENDS).some(({ isReady }) => isReady)).toBe(false);
    expect(offered(other.battle, other.me, STILLS)).toHaveLength(0);
  });

  it('end in 10d12 force damage by the newer rules wherever the creature is, half of it on a save made', () => {
    const dealt = (save: [number, number]): number => {
      const at = faced();
      sets(at);
      again(at);
      at.foe.at = 399;
      const beats = handDoes(at.battle, at.me, ENDS, { targets: ['foe'] }, rolls(...Array(10).fill([6, 12]), save));
      expect(trembles(at.battle)).toBe(false);
      return Number(dealtTo(beats, 'foe')['force']);
    };
    expect([dealt(FAILED), dealt(MADE)]).toEqual([60, 30]);
  });

  it('are ended in place of one attack of the Attack action by the newer rules alone', () => {
    const left = (edition: RulesEdition): number => {
      const at = faced(edition);
      sets(at);
      return offered(at.battle, at.me, ENDS).filter(({ isReady }) => isReady).length;
    };
    expect([left('5.2.1'), left('5.1')]).toEqual([1, 0]);
  });

  it('bring one down to 0 hit points by the older rules, or deal 10d10 necrotic damage on a save made', () => {
    const ended = (save: [number, number]) => {
      const at = faced('5.1');
      sets(at);
      again(at);
      const beats = handDoes(at.battle, at.me, ENDS, { targets: ['foe'] }, rolls(save, ...Array(10).fill([5, 10])));
      return { hp: at.foe.hp, dealt: dealtTo(beats, 'foe')['necrotic'] };
    };
    expect(ended(FAILED).hp).toBe(0);
    expect(ended(MADE).hp).toBeGreaterThan(0);
    expect(ended(MADE).dealt).toBeGreaterThan(9);
  });

  it('are in one creature at a time, and are stilled with no harm at no action', () => {
    const at = faced();
    at.friend.side = 'wild';
    sets(at);
    again(at);
    sets(at, 'friend');
    expect([trembles(at.battle), trembles(at.battle, 'friend')]).toEqual([false, true]);
    const hp = at.friend.hp;
    const spent = { ...at.me.spent };
    handDoes(at.battle, at.me, STILLS);
    expect(trembles(at.battle, 'friend')).toBe(false);
    expect(at.friend.hp).toBe(hp);
    expect([at.me.spent.action, at.me.spent.bonus]).toEqual([spent.action, spent.bonus]);
  });

  describe('left to itself', () => {
    /** A monk that gets no farther than the cells beside it, for it to think of what it does and not of where. */
    const slow = (hp: number): Faced => {
      const at = faced('5.2.1', 17, { hp, ac: 5 });
      at.me.creature = { ...at.me.creature, speed: { walk: 5 } };
      return at;
    };

    /** What a monk uses of itself in a turn against a foe, till it has nothing left to do or has used what is waited for. */
    const turnOf = (at: Faced, till?: string): string[] => {
      const told: string[] = [];
      for (let step = 0; step < 12 && !(till && told.includes(till)); step++) {
        const beats = takeStep(at.battle, at.me, rolls());
        if (!beats) break;
        told.push(...beats.flatMap((one) => (one.is === 'use' ? [one.spell ?? one.name] : [])));
      }
      return told;
    };

    it('sets them in a foe with hit points to spare, and ends them the turn after that', () => {
      const at = slow(400);
      const first = turnOf(at);
      expect([first.includes(PALM), first.includes(ENDS)]).toEqual([true, false]);
      again(at);
      expect(turnOf(at, ENDS)).toContain(ENDS);
    });

    it('sets none in a foe that is as good as felled without them', () => {
      expect(turnOf(slow(40))).not.toContain(PALM);
    });
  });

  it('are worth setting to one left to itself while it has nobody under them, and nothing after', () => {
    const at = faced('5.2.1', 17, { hp: 400 });
    const palm = spellOfFeature(PALM, '5.2.1') as Spell;
    const worth = (): number => worthOfTremors(at.battle, at.me, at.foe, palm, () => 10);
    expect(worth()).toBeGreaterThan(0);
    sets(at);
    expect(worth()).toBe(0);
  });

  it('are asked about as the hit lands, where the party is asked for what follows one', () => {
    const { asked } = askedThrough(
      () => faced().battle,
      (battle, draws) => handDoes(battle, fighterIn(battle, 'me'), 'Unarmed Strike', { targets: ['foe'] }, draws),
      rolls(HIT),
      []
    );
    expect(asked.every(({ about }) => about.is !== 'damage')).toBe(true);
  });
});
