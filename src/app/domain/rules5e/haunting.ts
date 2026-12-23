import { decide, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { boonsOf, canAct } from '@axe/domain/rules5e/battle';
import { isEthereal } from '@axe/domain/rules5e/battle-ground';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import { isReady } from '@axe/domain/rules5e/blows';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import { hasThing, thingOf } from '@axe/domain/rules5e/had-things';
import { inflict, sap } from '@axe/domain/rules5e/harm';
import { countsAsOneOf } from '@axe/domain/rules5e/kin';
import { isWardedFromSouls } from '@axe/domain/rules5e/magic-jar';
import type { Haunting, SmallAction } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDice } from '@axe/domain/rules5e/rules-dice';

/** What those have who lie in a trance awake to what is about them in place of sleeping. */
const TRANCE = 'Trance';

/** The spell that takes whoever casts it over to the ethereal plane. */
const ETHEREALNESS = 'etherealness';

type Haunts = SmallAction & { haunts: Haunting };

/** What a creature troubles the sleep of others by (see `SmallAction.haunts`), where it does. */
function hauntingOf({ creature }: Pick<Fighter, 'creature'>): Haunts | undefined {
  return creature.actions?.find((one): one is Haunts => 'haunts' in one && one.haunts !== undefined);
}

/**
 * Whether a creature may trouble the sleep of others now: it can act, it has what it does so with, and it gets to the
 * ethereal plane, from where it comes at them, whatever stands between, all through the night.
 */
function isAbroad(by: Fighter, haunting: Haunts): boolean {
  if (!canAct(by) || !isReady(by, haunting)) return false;
  const { actions = [], traits = [] } = by.creature;
  const crosses = [...actions, ...traits].some(
    (one) =>
      ('kind' in one && one.kind === 'crosses') ||
      ('spells' in one && one.spells?.some(({ spell }) => spell === ETHEREALNESS) === true)
  );
  return crosses || isEthereal(by);
}

/**
 * Whether one creature may come at another in its sleep: of a kind it does that to, that sleeps, with no ward on it
 * against such a one, nor against anything that would come at its soul.
 */
function mayHaunt(battle: Battle, by: Fighter, { only }: Haunting, whom: Fighter): boolean {
  const { creature } = whom;
  if (whom.dead || whom.hp <= 0 || creature.traits?.some(({ name }) => name === TRANCE)) return false;
  if ((only && !countsAsOneOf(creature, only)) || isWardedFromSouls(battle, whom)) return false;
  return !boonsOf(whom).some(({ wardedFrom }) => wardedFrom !== undefined && countsAsOneOf(by.creature, wardedFrom));
}

/** Has a creature keep the soul of one that is dead of what it did to it asleep, where it keeps such a one’s. */
function keepSoul(by: Fighter, one: Fighter, { keepsSoul }: Haunting): Beat[] {
  if (!one.dead || !keepsSoul || (keepsSoul.evil && !/evil/i.test(one.creature.alignment))) return [];
  one.soulKept = { by: by.id, in: keepsSoul.in };
  return [{ is: 'soulKept', who: one.id, by: by.id, name: keepsSoul.in, on: true }];
}

/**
 * Has each creature about that troubles the sleep of others do so to one of some who lie down to a long rest, which it
 * picks: by itself the one with the fewest hit points when it is hale of those no other troubles, or of them all where
 * there is none. That one has no good of the rest (see `restLostBy`), where no save it has against it keeps it from that,
 * till `endHaunting` has it wake up; and where it is touched and not made to dream, its most hit points are so many
 * fewer from now on (see `Haunting`).
 */
export function hauntSleepers(
  battle: Battle,
  asleep: readonly Fighter[],
  about: readonly Fighter[],
  draw: Draw
): Beat[] {
  const beats: Beat[] = [];
  const haunted = new Set<Fighter>();
  for (const by of about) {
    const haunting = hauntingOf(by);
    if (!haunting || !isAbroad(by, haunting)) continue;
    const { name, haunts } = haunting;
    const those = asleep
      .filter((one) => mayHaunt(battle, by, haunts, one))
      .sort((a, b) => Number(haunted.has(a)) - Number(haunted.has(b)) || a.maxHp - b.maxHp);
    const options = those.map(({ id }) => ({ id, name, who: id }));
    const pick = decide(battle, by, { is: 'haunts', who: by.id, name }, options, () => those[0]?.id ?? PASS);
    const whom = those.find(({ id }) => id === pick);
    if (!whom) continue;
    haunted.add(whom);
    if (haunts.save) {
      const save = rollSave(battle, whom, haunts.save, haunts.dc ?? 0, { name, by: by.id, spell: true }, draw);
      beats.push(save.beat);
      if (save.made) continue;
    }
    whom.effects.push({ name, from: by.id, noRest: 'longRest' });
    beats.push({ is: 'haunted', who: whom.id, by: by.id, name });
    if (haunts.saps) {
      const lost = rollDice(haunts.saps, draw).total;
      beats.push(...sap(battle, whom, lost, { name, by: by.id, till: 'magic' }, draw), ...keepSoul(by, whom, haunts));
    }
  }
  return beats;
}

/**
 * Has those haunted in their sleep wake up as the rest is over: what kept them from having any good of it ends, and what
 * was to harm them as they wake does, taking as much off the most hit points they have. The soul of one that dies of it
 * is kept where the one that haunted it keeps them (see `Haunting.keepsSoul`).
 */
export function endHaunting(battle: Battle, slept: readonly Fighter[], about: readonly Fighter[], draw: Draw): Beat[] {
  const beats: Beat[] = [];
  for (const by of about) {
    const { name, haunts } = hauntingOf(by) ?? {};
    if (!haunts || name === undefined) continue;
    const isIts = (one: Fighter['effects'][number]): boolean =>
      one.name === name && one.from === by.id && one.noRest === 'longRest';
    for (const one of slept.filter(({ effects }) => effects.some(isIts))) {
      dropEffects(one, isIts);
      if (!haunts.harms) continue;
      const effect = { damage: [haunts.harms], maxHpDown: true as const };
      beats.push(...inflict(battle, by, one, effect, { name, by: by.id }, { magical: true }, draw));
      beats.push(...keepSoul(by, one, haunts));
    }
  }
  return beats;
}

/** Lets those souls go that somebody kept who is dead now, or in something of its that is broken. */
export function freeSouls(battle: Battle): Beat[] {
  const all = [...battle.fighters, ...(battle.about ?? [])];
  return all.flatMap((one): Beat[] => {
    const { soulKept: kept } = one;
    const by = kept && all.find(({ id }) => id === kept.by);
    if (!kept || !by || (!by.dead && (!thingOf(by, kept.in) || hasThing(by, kept.in)))) return [];
    delete one.soulKept;
    return [{ is: 'soulKept', who: one.id, by: by.id, name: kept.in, on: false }];
  });
}
