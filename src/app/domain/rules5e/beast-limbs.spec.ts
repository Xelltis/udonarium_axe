import { isBarred } from '@axe/domain/rules5e/barred-uses';
import { type Battle, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import type { ClassPicks } from '@axe/domain/rules5e/class-choices';
import { moverOf } from '@axe/domain/rules5e/gait';
import { hasHands, mayHandle } from '@axe/domain/rules5e/grappling';
import { type Creature, RULES_EDITIONS, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { formsFor } from '@axe/domain/rules5e/shapes';
import { stopsFor } from '@axe/domain/rules5e/snare-stops';
import { kegAt } from '@axe/domain/rules5e/snares';
import { inTheWay, mayPick } from '@axe/domain/rules5e/thieving';
import { usesOf } from '@axe/domain/rules5e/uses';
import { mayKnow, wildShapeAsked, wildShapeOf } from '@axe/domain/rules5e/wild-shapes';
import { hasGearAtHand } from '@axe/domain/rules5e/worn-in-shape';
import { type Faced, facing, handDoes, heroOf } from '@axe/testing/rules5e-adventurers';
import { rolls } from '@axe/testing/rules5e-fights';

const NEWER: RulesEdition = '5.2.1';
const OLDER: RulesEdition = '5.1';

/** A druid of level 8 as it is. */
function druid(edition: RulesEdition, picks: ClassPicks = {}): Faced {
  return facing(heroOf('druid', 8, edition, { people: 'human', ...picks }), edition);
}

/** The druid as it is turned into a beast. */
function shaped(edition: RulesEdition, into: string, picks: ClassPicks = {}): Faced {
  const at = druid(edition, picks);
  handDoes(at.battle, at.me, wildShapeOf(8), {}, rolls(), ({ way }) => way === into);
  at.me.spent = freshTurn();
  return at;
}

const KNOWS_AN_APE: ClassPicks = { 'known-form-1': 'ape' };
const drinks = (battle: Battle, me: Fighter): boolean =>
  (['action', 'bonus'] as const).some((as) =>
    usesOf(battle, me, as).some((use) => use.action.pouch && !isBarred(battle, me, use))
  );

describe('a druid in the shape of a beast', () => {
  it('has the hands of the beast and not its own, whatever kind it is of itself', () => {
    for (const edition of RULES_EDITIONS) {
      const { battle, me } = druid(edition, KNOWS_AN_APE);
      expect([hasHands(battle, me), mayHandle(battle, me), moverOf(me).opens]).toEqual([true, true, true]);
      const wolf = shaped(edition, 'wolf');
      expect(wolf.me.creature.type).toBe(edition === NEWER ? 'humanoid' : 'beast');
      expect(hasHands(wolf.battle, wolf.me)).toBe(false);
      expect([mayHandle(wolf.battle, wolf.me), moverOf(wolf.me).opens]).toEqual([false, false]);
      const ape = shaped(edition, 'ape', KNOWS_AN_APE);
      expect(mayHandle(ape.battle, ape.me)).toBe(true);
    }
  });

  it('speaks as the beast does by the older rules, and with its own voice by the newer', () => {
    expect([shaped(OLDER, 'wolf').me.creature.mute, shaped(NEWER, 'wolf').me.creature.mute]).toEqual([true, undefined]);
  });

  it('drinks what it wears in a shape that can wear it, and nothing that went into the shape', () => {
    for (const edition of RULES_EDITIONS) {
      const of = (into: string) => {
        const at = druid(edition, KNOWS_AN_APE);
        at.battle.pouch = { 'potion-of-healing': 1 };
        handDoes(at.battle, at.me, wildShapeOf(8), {}, rolls(), ({ way }) => way === into);
        at.me.spent = freshTurn();
        return [hasGearAtHand(at.me), drinks(at.battle, at.me)];
      };
      expect([of('ape'), of('wolf')], edition).toEqual([
        [true, true],
        [false, false],
      ]);
    }
  });

  it('uses the goods of the party in a shape that has its own things about it, and in no other', () => {
    for (const edition of RULES_EDITIONS) {
      const of = (into?: string, gear?: 'merged') => {
        const at = into ? shaped(edition, into, KNOWS_AN_APE) : druid(edition);
        if (gear) at.me.form = { ...at.me.form!, gear };
        at.battle.goods = { antitoxin: 1 };
        return (['action', 'bonus'] as const).some((as) =>
          usesOf(at.battle, at.me, as).some(
            (use) => use.action.gear === 'antitoxin' && !isBarred(at.battle, at.me, use)
          )
        );
      };
      expect([of(), of('ape'), of('ape', 'merged'), of('wolf')], edition).toEqual([true, true, false, false]);
    }
  });

  it('may be a swarm of beasts where it knows the form of one, and nobody turned by a spell is', () => {
    const { battle, me } = druid(NEWER);
    const ids = (only?: readonly string[]) =>
      formsFor(battle, me, { ...wildShapeAsked(8, NEWER), ...(only ? { only } : {}) }, me).map(({ id }) => id);
    expect(ids(['swarm-of-rats', 'wolf'])).toEqual(['swarm-of-rats', 'wolf']);
    expect(ids().filter((id) => id.startsWith('swarm'))).toEqual([]);
    const from = (form: string) => [2, 4, 8].find((level) => mayKnow(form, level));
    const swarms = ['rats', 'insects', 'piranhas', 'bats', 'ravens', 'venomous-snakes'];
    expect(swarms.map((of) => from(`swarm-of-${of}`))).toEqual([2, 4, 8, 8, 8, undefined]);
  });
});

/** Somebody as it is, with thieves’ tools on it. */
const withTools = ({ creature }: Fighter): Creature => ({
  ...creature,
  traits: [...(creature.traits ?? []), { name: 'Tools', text: '', does: 'thievesTools' }],
});

describe('what takes hands of what is about on the ground', () => {
  const both = (edition: RulesEdition, does: (at: Faced) => unknown) => [
    does(druid(edition)),
    does(shaped(edition, 'wolf')),
  ];

  it('is done by nobody without them: a lock is not picked, and no light is put to a keg', () => {
    for (const edition of RULES_EDITIONS) {
      const picks = ({ battle, me }: Faced): boolean => {
        me.creature = withTools(me);
        return mayPick(battle, me, { cells: [me.at - 20] });
      };
      expect(both(edition, picks)).toEqual([true, false]);
      const lights = ({ battle, me }: Faced): boolean => {
        battle.snares = [kegAt('keg', me.at + 4, 1)];
        return usesOf(battle, me, 'action').some(({ action }) => action.kind === 'save' && action.keg === true);
      };
      expect(both(edition, lights)).toEqual([true, false]);
    }
  });

  it('is all there is to a trap but what sets it off and what strength alone does', () => {
    const roof = ({ battle, me }: Faced): string[] => {
      const cell = me.at - 20;
      battle.snares = [{ id: 'roof', kind: 'roof', cells: [cell], tier: 1, known: true, found: ['ceiling', 'wire'] }];
      return stopsFor(battle, me, battle.snares[0]).map(({ id }) => id);
    };
    expect(both(OLDER, roof)).toEqual([['cut', 'knock-over'], ['knock-over']]);
    expect(both(NEWER, roof)).toEqual([['cut'], []]);
  });

  it('is not walked up to by one left to itself without them', () => {
    const waits = ({ battle, me }: Faced) => {
      me.creature = withTools(me);
      const cell = me.at - 20;
      battle.locks = [{ cells: [cell] }];
      battle.ground.cells[cell] = GROUND.solid | GROUND.opaque;
      const isShut = (): boolean => (battle.ground.cells[cell] & GROUND.solid) !== 0;
      return inTheWay(battle, me, () => (isShut() ? [] : [cell]))?.what;
    };
    expect(both(NEWER, waits)).toEqual(['lock', undefined]);
  });
});
