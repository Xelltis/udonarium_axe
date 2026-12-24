import { strewnBy } from '@axe/domain/rules5e/ammo';
import { type Battle, type Fighter, homeOf, isUp } from '@axe/domain/rules5e/battle';
import { berriesLeft, HANDING_OVER, hasBerriesAbout, withoutBerries } from '@axe/domain/rules5e/berries';
import { asideUsesOf, type Leisure, leisureOf, secondsAside } from '@axe/domain/rules5e/casting-aside';
import { armourOf } from '@axe/domain/rules5e/conditions';
import { missingOf } from '@axe/domain/rules5e/divided-healing';
import { toAnoint } from '@axe/domain/rules5e/eye-ointment';
import { familiarWanted } from '@axe/domain/rules5e/familiar-aside';
import {
  HAND_ANOINT,
  HAND_DRESS,
  HAND_GATHER,
  type HandOrder,
  handReach,
  type HandUse,
  type LookedOver,
  poolDrawOf,
  prospectsOf,
} from '@axe/domain/rules5e/hand';
import { isPastHealing } from '@axe/domain/rules5e/harm';
import { GO_HOME } from '@axe/domain/rules5e/jar-bodies';
import { isSoulInJar, leftBodyOf } from '@axe/domain/rules5e/magic-jar';
import { heldAgain } from '@axe/domain/rules5e/reasserting';
import { slotKeyOf } from '@axe/domain/rules5e/slot-keys';
import { wearsArmour } from '@axe/domain/rules5e/wearing';
import { mayDress } from '@axe/domain/rules5e/worn-in-shape';

/** The longest one who acts by itself takes over a casting of its own accord, in seconds. */
const LONGEST_S = 600;
/** The share of its hit points one of the party has left at the most for another to heal it of their own accord. */
const WOUNDED = 0.5;
/** The share of its slots one keeps for the fights to come, which it does not heal out of of its own accord. */
const KEPT = 0.5;

/** A way there is to heal somebody of the party, and how much of what they miss it gives back. */
interface Healing {
  readonly order: HandOrder;
  readonly slot: number;
  readonly heals: number;
}

/**
 * What one of the party who acts by itself does of its own accord with no fight on, or null for nothing: raises one of
 * them who lies dead, before the time for that runs out (see `raisingOf`); keeps the dead it has made rise under it (see
 * `holdingOn`); and heals whoever of them has lost half their hit points, the worst off first, one who lies fallen
 * before anybody. That takes the least slot that will do, and none at all once half of its slots are spent, but for one
 * who lies fallen. Once that many are gone it does before anything else what gives it some back, where it can; and with
 * nobody to heal, it makes ointment for whoever by it has eyes that rot (see `toAnoint`), puts on again what fell off it
 * (see `dress`), searches for what it shot in the fight (see `gatherUp`), guards itself for the day (see
 * `guardingItself`), hands berries out to those that have none, casts what it has to beforehand (see `beforehand`),
 * keeps a spell for when it is hurt (see `keptForLater`), and sees to having its familiar with it (see
 * `familiarWanted`). One whose soul is in a container goes back to its own body, unless that lies fallen.
 */
export function tendingOf(battle: Battle, fighter: Fighter): HandOrder | null {
  if (isSoulInJar(fighter)) return homeward(battle, fighter);
  if (!isUp(fighter)) return null;
  const leisure = leisureOf(battle, fighter);
  const { at, fresh, look } = leisure;
  const uses = leisure.uses.filter((use) => use.isReady && (use.sort === 'spell' || use.sort === 'deed'));
  const raising = raisingOf(at, fresh, uses, look);
  if (raising) return raising;
  const holding = holdingOn(at, fresh, uses, look);
  if (holding) return holding;
  const isSparing = slotShareLeft(fighter) <= KEPT;
  const rite = isSparing ? riteOf(leisure) : undefined;
  if (rite) return { key: rite.key };
  const wounded = battle.fighters
    .filter((one) => homeOf(one) === homeOf(fighter) && !one.dead && one.hp <= one.maxHp * WOUNDED)
    .filter((one) => !isPastHealing(one))
    .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
  for (const one of wounded) {
    const ways = uses.flatMap((use) => {
      if (isSparing && use.slot && one.hp > 0) return [];
      return secondsAside(battle, fighter, use.key, look) > LONGEST_S ? [] : healingBy(at, fresh, use, one, look);
    });
    const [best] = ways.sort((a, b) => a.slot - b.slot || b.heals - a.heals);
    if (best) return best.order;
  }
  if (toAnoint(at, fresh)) return { key: HAND_ANOINT };
  if (mayDress(fighter)) return { key: HAND_DRESS };
  if (strewnBy(fighter) > 0) return { key: HAND_GATHER };
  return (
    guardingItself(at, fresh, uses, look) ??
    sharingBerries(at, fresh, uses, look) ??
    beforehand(at, fresh, uses, look) ??
    keptForLater(fresh, uses, look) ??
    familiarWanted(at, fresh, uses, look)
  );
}

/** Going back to its own body for a soul in a container, where that is not down and near enough. */
function homeward(battle: Battle, soul: Fighter): HandOrder | null {
  if ((leftBodyOf(battle, soul)?.hp ?? 0) <= 0) return null;
  const home = asideUsesOf(battle, soul).find(({ name, isReady }) => isReady && name === GO_HOME);
  return home ? { key: home.key } : null;
}

/**
 * Raising one of its side who lies dead, out of the least slot, however long that takes; or, where it cannot as things
 * stand, having the body of one kept as it was (see `BoonGiven.reposes`), by what is the soonest done, for whoever may
 * later.
 */
function raisingOf(battle: Battle, fighter: Fighter, uses: readonly HandUse[], look: LookedOver): HandOrder | null {
  if (!battle.fighters.some((one) => homeOf(one) === homeOf(fighter) && one.dead && !one.called)) return null;
  const spells = uses.flatMap((use) => {
    const spell = look.behind(use.key)?.cast?.spell;
    return spell ? [{ ...use, spell }] : [];
  });
  const raising = spells.filter(({ spell }) => spell.kind === 'raise');
  const keeping = spells.filter(({ spell }) => spell.gives?.reposes);
  const inTurn = [
    ...raising.sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0)),
    ...keeping.sort((a, b) => secondsAside(battle, fighter, a.key, look) - secondsAside(battle, fighter, b.key, look)),
  ];
  const reach = handReach(battle, fighter);
  for (const { key } of inTurn) {
    const [found] = prospectsOf(battle, fighter, key, reach, {}, look);
    if (found) return { key, targets: [found.who], ...(found.feet > 0 ? { to: found.from } : {}) };
  }
  return null;
}

/**
 * Taking hold again of the dead it has made rise before they are under it no more (see `heldAgain`): of as many of them as
 * it can, out of the least slot that does for those.
 */
function holdingOn(
  battle: Battle,
  fighter: Fighter,
  uses: readonly HandUse[],
  { behind }: LookedOver
): HandOrder | null {
  const ways = uses.flatMap((use) => {
    const cast = behind(use.key)?.cast;
    return cast?.spell.summon?.renews ? [{ use, cast }] : [];
  });
  const [best] = ways
    .map(({ use, cast }) => ({ use, whom: heldAgain(battle, fighter, cast) }))
    .filter(({ whom }) => whom.length > 0)
    .sort((a, b) => b.whom.length - a.whom.length || (a.use.slot ?? 0) - (b.use.slot ?? 0));
  return best ? { key: best.use.key, targets: best.whom.map(({ id }) => id) } : null;
}

/**
 * Casting on itself what lasts a creature for hours and no fight leaves the time for (see `turnsToCast`), where none of
 * its side is under that yet.
 */
function beforehand(
  battle: Battle,
  fighter: Fighter,
  uses: readonly HandUse[],
  { behind }: LookedOver
): HandOrder | null {
  const isUnder = (one: Fighter, name: string): boolean => one.effects.some((effect) => effect.name === name);
  const found = uses.find(({ key, asks, name }) => {
    const spell = behind(key)?.cast?.spell;
    if (spell?.kind !== 'gives' || spell.cast !== 'long' || spell.concentration || asks !== 'ally') return false;
    if (spell.gives?.cloud) return false;
    if ((spell.seconds ?? 0) > LONGEST_S) return false;
    return !battle.fighters.some((one) => homeOf(one) === homeOf(fighter) && isUnder(one, name));
  });
  return found ? { key: found.key, targets: [fighter.id] } : null;
}

/**
 * Casting on itself what guards one without armour for hours to come (see `BoonGiven.acBase`), better than it is guarded
 * without: with the first slot of the day, or with none.
 */
function guardingItself(
  battle: Battle,
  fighter: Fighter,
  uses: readonly HandUse[],
  { behind }: LookedOver
): HandOrder | null {
  if (wearsArmour(fighter)) return null;
  const own = armourOf(fighter);
  const found = uses.find(({ key, asks, slot }) => {
    const acBase = behind(key)?.cast?.spell.gives?.acBase;
    if (acBase === undefined || asks !== 'ally' || (slot && slotShareLeft(fighter) < 1)) return false;
    return armourOf({ ...fighter, effects: [...fighter.effects, { name: '', from: '', boon: { acBase } }] }) > own;
  });
  return found ? { key: found.key, targets: [fighter.id] } : null;
}

/** Handing some of the berries it has to a friend that has none, for each to have some to bring one that falls round with. */
function sharingBerries(
  battle: Battle,
  fighter: Fighter,
  uses: readonly HandUse[],
  look: LookedOver
): HandOrder | null {
  const giving = uses.find(({ name }) => name === HANDING_OVER);
  if (!giving || berriesLeft(fighter) < 2) return null;
  const without = new Set(withoutBerries(battle, fighter).map(({ id }) => id));
  const reach = handReach(battle, fighter);
  const [found] = prospectsOf(battle, fighter, giving.key, reach, {}, look).filter(({ who }) => without.has(who));
  return found ? { key: giving.key, targets: [found.who], ...(found.feet > 0 ? { to: found.from } : {}) } : null;
}

/** The rounds at the most that a spell worth keeping for a fight lasts, a longer one being cast ahead of it. */
const FOR_A_FIGHT = 100;

/**
 * Keeping a spell on itself that takes effect as it is hurt (see `keepOnItself`), while it has not spent a slot and has
 * none kept yet: that of the highest level that lasts a fight at the most and needs no concentrating on.
 */
function keptForLater(fighter: Fighter, uses: readonly HandUse[], { behind }: LookedOver): HandOrder | null {
  if (slotShareLeft(fighter) < 1 || fighter.effects.some(({ keeps }) => keeps !== undefined)) return null;
  const guards = uses.flatMap(({ key }) => {
    const { spell, keeps } = behind(key)?.cast ?? {};
    if (spell?.works?.does !== 'keeps' || !keeps || keeps.spell.kind !== 'gives' || keeps.spell.concentration)
      return [];
    const { lasts, level } = keeps.spell;
    return level > 1 && lasts && lasts <= FOR_A_FIGHT ? [{ key, level }] : [];
  });
  const [best] = guards.sort((a, b) => b.level - a.level);
  return best ? { key: best.key } : null;
}

/** What a creature may do that gives it back slots it has spent, where it still may. */
function riteOf({ uses, look: { behind } }: Leisure): HandUse | undefined {
  const isRite = (key: string): boolean => {
    const { action, trade } = behind(key) ?? {};
    return action?.kind === 'regains' || (trade !== undefined && 'back' in trade.by.gain);
  };
  const rites = uses.filter(({ key, isReady }) => isReady && isRite(key));
  return rites.sort((a, b) => (b.slot ?? Infinity) - (a.slot ?? Infinity))[0];
}

/** How a use would heal somebody, walking up to them where it has to, or nothing where it would not. */
function healingBy(battle: Battle, fighter: Fighter, use: HandUse, whom: Fighter, look: LookedOver): Healing[] {
  const { key, slot = 0, asks } = use;
  const missing = missingOf(whom);
  if (asks === 'nothing') {
    const behind = look.behind(key);
    const berries = behind?.cast?.spell.gives?.berries ?? 0;
    if (berries > 0) {
      return !hasBerriesAbout(battle, fighter) ? [{ order: { key }, slot, heals: Math.min(missing, berries) }] : [];
    }
    const heals = whom.id === fighter.id && behind?.action.kind === 'heal';
    return heals ? [{ order: { key }, slot, heals: missing }] : [];
  }
  const reach = handReach(battle, fighter);
  const found = prospectsOf(battle, fighter, key, reach, {}, look).find(({ who }) => who === whom.id);
  if (found?.is !== 'heals' || found.isDaring || found.amount <= 0) return [];
  const pool = poolDrawOf(battle, fighter, key, whom.id, {}, look);
  if (pool && pool.amount < 1) return [];
  const order: HandOrder = {
    key,
    targets: [whom.id],
    ...(found.feet > 0 ? { to: found.from } : {}),
    ...(pool ? { amount: pool.amount, cures: pool.cures } : {}),
  };
  return [{ order, slot, heals: Math.min(missing, found.amount) }];
}

/** The share of the slots of a creature that is left, by their levels; none for one who has none. */
export function slotShareLeft({ creature: { actions = [] }, used }: Fighter): number {
  const slots = new Map(
    actions.flatMap((one) =>
      one.kind === 'spells'
        ? Object.entries(one.slots ?? {}).map(([level, most]) => [slotKeyOf(one, level), { level, most }] as const)
        : []
    )
  );
  const worth = (count: (key: string, most: number) => number): number =>
    [...slots].reduce((sum, [key, { level, most }]) => sum + Number(level) * count(key, most), 0);
  const whole = worth((_, most) => most);
  return whole > 0 ? worth((key, most) => Math.max(0, most - (used[key] ?? 0))) / whole : 0;
}
