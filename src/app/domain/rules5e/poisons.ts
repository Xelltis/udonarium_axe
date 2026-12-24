import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { gearName } from '@axe/domain/rules5e/gear-names';
import { askSaves } from '@axe/domain/rules5e/harm';
import { drawnFrom, type PoisonId } from '@axe/domain/rules5e/poison-vials';
import type { ConditionGiven, Creature, HitEffect, RulesEdition, SaveAsked } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** What each poison of the books does to whoever it gets at, and having it do so. */

/** What lasts so many hours, as conditions count time. */
const hours = (count: number): Pick<ConditionGiven, 'until' | 'minutes'> => ({ until: 'minute', minutes: count * 60 });

/** One laid out by poison, that comes to as it is harmed, and as it is shaken where that does it. */
const outCold = (shaken: boolean): ConditionGiven => ({
  is: 'unconscious',
  while: 'poisoned',
  until: 'hurt',
  ...(shaken ? { shaken } : {}),
});

/** Harm of poison, half of it for one who saves. */
const harmful = (dc: number, dice: string): SaveAsked => ({
  save: 'con',
  dc,
  half: true,
  fail: { damage: [{ dice, type: 'poison' }] },
});

const sickening = (dc: number, conditions: ConditionGiven[], more: Partial<SaveAsked> = {}): SaveAsked => ({
  save: 'con',
  dc,
  fail: { conditions },
  ...more,
});

/** The poison that lays out whoever fails its save by far, which each book has under a name of its own. */
const SLEEPING = sickening(13, [{ is: 'poisoned', until: 'hour' }], {
  worse: { conditions: [outCold(true)] },
  worseBy: 5,
});

/** The dose that is swallowed and does nothing till the stroke of midnight. */
const TILL_MIDNIGHT: SaveAsked = { save: 'con', sure: true, fail: { midnight: harmful(17, '9d6') } };

const PALE: SaveAsked = {
  save: 'con',
  dc: 16,
  fail: {
    damage: [{ dice: '1d6', type: 'poison' }],
    maxHpDown: 'poison',
    maxHpKept: 'over',
    conditions: [
      {
        is: 'poisoned',
        until: 'cured',
        wastes: {
          at: 'day',
          dice: '1d6',
          against: { ability: 'con', dc: 16 },
          ends: 7,
          tillOver: true,
          harms: 'poison',
        },
      },
    ],
  },
};

const FUMES: SaveAsked = {
  save: 'con',
  dc: 13,
  fail: {
    damage: [{ dice: '3d6', type: 'poison' }],
    festers: { damage: [{ dice: '1d6', type: 'poison' }], asks: { save: 'con', dc: 13, made: 3 }, venom: true },
  },
};

const TORPID: Readonly<Record<RulesEdition, HitEffect>> = {
  '5.1': {
    conditions: [
      { is: 'poisoned', until: 'minute', hours: '4d6' },
      { is: 'incapacitated', while: 'poisoned' },
    ],
  },
  '5.2.1': {
    conditions: [{ is: 'poisoned', until: 'minute', hours: '4d6' }],
    gives: { speedTimes: 0.5, while: 'poisoned' },
  },
};

const DOES: Readonly<Record<PoisonId, (edition: RulesEdition) => SaveAsked>> = {
  'assassins-blood': () => ({
    ...harmful(10, '1d12'),
    fail: { damage: [{ dice: '1d12', type: 'poison' }], conditions: [{ is: 'poisoned', ...hours(24) }] },
  }),
  'burnt-othur-fumes': () => FUMES,
  'crawler-mucus': () =>
    sickening(13, [
      { is: 'poisoned', until: 'minute', saveEnds: true },
      { is: 'paralyzed', while: 'poisoned' },
    ]),
  'drow-poison': () => SLEEPING,
  'essence-of-ether': () => sickening(15, [{ is: 'poisoned', ...hours(8) }, outCold(true)]),
  malice: () =>
    sickening(15, [
      { is: 'poisoned', until: 'hour' },
      { is: 'blinded', while: 'poisoned' },
    ]),
  'midnight-tears': () => TILL_MIDNIGHT,
  'oil-of-taggit': () => sickening(13, [{ is: 'poisoned', ...hours(24) }, outCold(false)]),
  'pale-tincture': () => PALE,
  'purple-worm-poison': (edition) => (edition === '5.1' ? harmful(19, '12d6') : harmful(21, '10d6')),
  'serpent-venom': () => harmful(11, '3d6'),
  'spiders-sting': () => SLEEPING,
  torpor: (edition) => ({ save: 'con', dc: 15, fail: TORPID[edition] }),
  'truth-serum': () => sickening(11, [{ is: 'poisoned', until: 'hour' }]),
  'wyvern-poison': (edition) => harmful(edition === '5.1' ? 15 : 14, '7d6'),
};

/** What a dose of poison does to whoever it gets at (see `wayOfPoison`); nothing for what is no dose of any. */
export function poisonOf(battle: Pick<Battle, 'edition' | 'bestiary'>, id: string): SaveAsked | undefined {
  if (Object.hasOwn(DOES, id)) return DOES[id as PoisonId](battle.edition);
  const monster = drawnFrom(id);
  const creature = monster === undefined ? undefined : battle.bestiary?.of({ id: monster });
  return creature && venomIn(creature);
}

/** Whether what somebody is dealt or brought is poison's doing. */
function isVenomous({ damage = [], conditions = [] }: HitEffect = {}): boolean {
  return damage.some(({ type }) => type === 'poison') || conditions.some(({ is }) => is === 'poisoned');
}

/**
 * What the poison of a creature does to whoever it gets into, as it comes with one of its attacks: what that asks a save
 * against, or what it deals with none; nothing for a creature that has none.
 */
export function venomIn({ actions = [] }: Pick<Creature, 'actions'>): SaveAsked | undefined {
  for (const one of actions) {
    if (one.kind === 'save' && !one.area && isVenomous(one.fail)) {
      const { save, dc, fail, worse, worseBy, half } = one;
      return {
        save,
        dc,
        fail,
        ...(worse ? { worse } : {}),
        ...(worseBy ? { worseBy } : {}),
        ...(half ? { half } : {}),
      };
    }
    if (one.kind !== 'attack' || one.spell) continue;
    if (one.then && isVenomous(one.then.fail)) return one.then;
    const { damage = [], conditions = [], fells } = one.hit ?? {};
    const own = damage.filter(({ type }) => type === 'poison');
    const brings = conditions.filter(({ is }) => is === 'poisoned');
    if (own.length + brings.length < 1) continue;
    const fail = { damage: own, conditions: brings, ...(fells ? { fells } : {}) };
    return { save: 'con', sure: true, fail };
  }
  return undefined;
}

/** Has a dose of poison somebody used get at others, each rolling its own save against it. */
export function poisonThem(
  battle: Battle,
  by: Fighter,
  targets: readonly Fighter[],
  id: string,
  draw: Draw,
  { withBlow = false }: { readonly withBlow?: boolean } = {}
): Beat[] {
  const asked = poisonOf(battle, id);
  if (!asked) return [];
  return askSaves(battle, by, [...targets], asked, { name: gearName(id), ...(withBlow ? { withBlow } : {}) }, draw);
}
